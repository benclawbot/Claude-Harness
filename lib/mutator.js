/**
 * lib/mutator.js
 * Mutation cycle: generate candidates, apply one, eval, commit or rollback
 */

const { readFileSync } = require('fs');
const { join } = require('path');
const { execFileSync } = require('child_process');
const { loadConfig } = require('./config');
const { assertInvariantsUnchanged, snapshotInvariants } = require('./frozen-invariants');
const { writeMutationState } = require('./mutation-state');
const { deterministicReview } = require('./reviewer');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const SCORES_FILE = join(HARNESS_DIR, 'scores', 'eval-scores.json');

function gitTag(tag) {
  try {
    execFileSync('git', ['-C', HARNESS_DIR, 'tag', tag], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function gitDeleteTag(tag) {
  try {
    execFileSync('git', ['-C', HARNESS_DIR, 'tag', '-d', tag], { stdio: 'pipe' });
  } catch {
    // Best effort cleanup only.
  }
}

function gitCommit(msg) {
  try {
    execFileSync('git', ['-C', HARNESS_DIR, 'add', '-A'], { stdio: 'pipe' });
    execFileSync('git', ['-C', HARNESS_DIR, 'commit', '-m', msg], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function gitResetHard(tag) {
  execFileSync('git', ['-C', HARNESS_DIR, 'reset', '--hard', tag], { stdio: 'inherit' });
}

function currentSha() {
  return execFileSync('git', ['-C', HARNESS_DIR, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

function changedFiles() {
  const unstaged = execFileSync('git', ['-C', HARNESS_DIR, 'diff', '--name-only'], { encoding: 'utf8' });
  const staged = execFileSync('git', ['-C', HARNESS_DIR, 'diff', '--cached', '--name-only'], { encoding: 'utf8' });
  return [...new Set(`${unstaged}\n${staged}`.split('\n').map(s => s.trim()).filter(Boolean))];
}

function loadScores() {
  try {
    return JSON.parse(readFileSync(SCORES_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function latestRun(scores) {
  if (!scores || !Array.isArray(scores.history) || scores.history.length === 0) return null;
  return scores.history[scores.history.length - 1];
}

function buildEvidenceRecord(beforeScores, afterScores, delta) {
  const baselineRun = latestRun(beforeScores);
  const candidateRun = latestRun(afterScores);
  return {
    claim: 'Mutation improved weighted eval score',
    confidence: 'medium',
    evidence: {
      baselineRunId: baselineRun ? baselineRun.run_id : 'unknown-baseline',
      candidateRunId: candidateRun ? candidateRun.run_id : 'unknown-candidate',
      n: candidateRun && candidateRun.results ? candidateRun.results.length : 1,
      baselineScore: beforeScores.current.weighted,
      candidateScore: afterScores.current.weighted,
      delta,
    },
  };
}

function rollbackMutation(tag, config, patch = {}) {
  gitResetHard(tag);
  gitDeleteTag(tag);
  writeMutationState({
    phase: 'rolling-back',
    nextAction: 'rollback',
    ...patch,
  }, config);
}

function run(args) {
  const config = loadConfig();
  const scores = loadScores();
  if (!scores || !scores.baseline_established) {
    console.error('Baseline not established. Run `rsi eval run` at least twice first.');
    process.exit(1);
  }

  const tag = `mutate-${Date.now()}`;
  const baselineSha = currentSha();
  const invariantSnapshot = snapshotInvariants(config);
  gitTag(tag);

  console.log(`Mutation cycle started. Tag: ${tag}`);
  writeMutationState({
    phase: 'generating',
    baselineSha,
    candidateId: tag,
    gateStatus: 'pending',
    reviewStatus: 'pending',
    nextAction: null,
  }, config);

  // Read strategy prompt
  const strategyPath = join(HARNESS_DIR, 'strategies', 'mutator-prompt.md');
  const strategy = readFileSync(strategyPath, 'utf8');

  // Read signals
  const { readSignals } = require('./signal-store');
  const signals = [...readSignals('explicit'), ...readSignals('implicit')];

  // Read current harness files
  const readHarnessFile = name => {
    try { return readFileSync(join(HARNESS_DIR, name), 'utf8'); } catch { return ''; }
  };

  // Claude prompt for mutation generation
  const mutatorPrompt = `${strategy}

## Current Harness State (excerpts):
${readHarnessFile('prompts/system.md').slice(0, 500)}

## Recent Signals:
${signals.slice(-5).map(s => JSON.stringify(s)).join('\n')}

## Task:
Based on the signals above, generate 1 mutation candidate. Output in format:
Candidate 1:
  file: <file path>
  change: <concrete change description>
  why: <why this addresses feedback>
  plausibility: <0-1 score>

If no candidate scores >= 0.6, output: DEFER - <reason>
`;

  console.log('Analyzing feedback signals...');

  // Invoke Claude CLI for mutation generation
  let candidate;
  try {
    const output = execFileSync('claude', ['--print', mutatorPrompt], {
      encoding: 'utf8',
      timeout: 60000,
      stdio: 'pipe',
    });
    candidate = output;
  } catch (e) {
    console.log('Claude mutation generation skipped (CLI not available or timed out).');
    candidate = 'DEFER - mutator CLI not available';
  }

  if (candidate.startsWith('DEFER')) {
    console.log(candidate);
    writeMutationState({
      phase: 'deferred',
      candidateSummary: candidate.slice(0, 500),
      gateStatus: 'skipped',
      reviewStatus: 'skipped',
      nextAction: null,
    }, config);
    gitDeleteTag(tag);
    process.exit(0);
  }

  console.log('Mutation candidate generated (stub - full Claude integration pending)');
  console.log('Full cycle: candidate generated -> invariant gate -> evidence check -> adversarial review -> commit/rollback');
  writeMutationState({
    phase: 'gating',
    candidateSummary: candidate.slice(0, 1000),
  }, config);

  let invariantDiff;
  try {
    invariantDiff = assertInvariantsUnchanged(invariantSnapshot, config);
  } catch (error) {
    console.error(error.message);
    rollbackMutation(tag, config, {
      changedFiles: changedFiles(),
      gateStatus: 'fail',
      reviewStatus: 'skipped',
    });
    process.exit(1);
  }

  // Check score improvement
  const newScores = loadScores();
  if (newScores && newScores.current && scores.current) {
    const delta = newScores.current.weighted - scores.current.weighted;
    const files = changedFiles();

    if (delta >= config.mutation.minImprovement) {
      const evidenceRecord = buildEvidenceRecord(scores, newScores, delta);
      const review = deterministicReview({
        changedFiles: files,
        invariantDiff,
        evalResult: { status: 'pass' },
        evidenceRecord,
      }, config);

      writeMutationState({
        phase: 'reviewed',
        changedFiles: files,
        gateStatus: 'pass',
        reviewStatus: review.decision,
        nextAction: review.decision === 'approved' ? 'commit' : 'rollback',
      }, config);

      if (review.decision !== 'approved') {
        console.error(`Mutation rejected by reviewer: ${review.reasons.join('; ')}`);
        rollbackMutation(tag, config, {
          changedFiles: files,
          gateStatus: 'pass',
          reviewStatus: 'rejected',
        });
        process.exit(1);
      }

      console.log(`Score improved by ${delta}. Committing mutation.`);
      writeMutationState({
        phase: 'accepted',
        gateStatus: 'pass',
        reviewStatus: 'approved',
        nextAction: null,
      }, config);
      gitCommit(`Mutation: ${candidate.slice(0, 80)}`);
    } else if (delta <= config.mutation.maxRegression) {
      console.log(`Score degraded by ${delta}. Rolling back.`);
      rollbackMutation(tag, config, {
        changedFiles: files,
        gateStatus: 'pass',
        reviewStatus: 'skipped',
      });
    } else {
      console.log(`Score change ${delta} within inconclusive range. No commit.`);
      writeMutationState({
        phase: 'inconclusive',
        changedFiles: files,
        gateStatus: 'pass',
        reviewStatus: 'skipped',
        nextAction: null,
      }, config);
      gitDeleteTag(tag);
    }
  }

  process.exit(0);
}

module.exports = {
  buildEvidenceRecord,
  changedFiles,
  currentSha,
  run,
};
