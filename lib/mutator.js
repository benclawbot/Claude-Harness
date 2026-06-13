/**
 * lib/mutator.js
 * Mutation cycle: generate candidates, apply one, eval, commit or rollback
 */

const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const { execFileSync } = require('child_process');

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

function loadScores() {
  try {
    return JSON.parse(readFileSync(SCORES_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function run(args) {
  const scores = loadScores();
  if (!scores || !scores.baseline_established) {
    console.error('Baseline not established. Run `rsi eval run` at least twice first.');
    process.exit(1);
  }

  const tag = `mutate-${Date.now()}`;
  gitTag(tag);

  console.log(`Mutation cycle started. Tag: ${tag}`);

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

If no candidate scores >= 0.6, output: DEFER — <reason>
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
    candidate = 'DEFER — mutator CLI not available';
  }

  if (candidate.startsWith('DEFER')) {
    console.log(candidate);
    execFileSync('git', ['-C', HARNESS_DIR, 'tag', '-d', tag], { stdio: 'pipe' });
    process.exit(0);
  }

  console.log('Mutation candidate generated (stub — full Claude integration pending)');
  console.log('Full cycle: candidate generated → eval run → score check → commit/rollback');

  // Check score improvement
  const newScores = loadScores();
  if (newScores && newScores.current && scores.current) {
    const delta = newScores.current.weighted - scores.current.weighted;
    if (delta >= 0.05) {
      console.log(`Score improved by ${delta}. Committing mutation.`);
      gitCommit(`Mutation: ${candidate.slice(0, 80)}`);
    } else if (delta <= -0.03) {
      console.log(`Score degraded by ${delta}. Rolling back.`);
      gitResetHard(`^${tag}`);
    } else {
      console.log(`Score change ${delta} within inconclusive range. No commit.`);
      execFileSync('git', ['-C', HARNESS_DIR, 'tag', '-d', tag], { stdio: 'pipe' });
    }
  }

  process.exit(0);
}

module.exports = { run };
