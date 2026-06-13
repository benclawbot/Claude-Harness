/**
 * lib/eval-runner.js
 * Run all eval cases and produce weighted scores
 */

const { readFileSync, writeFileSync, readdirSync } = require('fs');
const { join } = require('path');
const { execSync } = require('child_process');
const { weightedScore } = require('./scorer');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const MANIFEST = join(HARNESS_DIR, 'evals', 'eval-manifest.yaml');
const SCORES_FILE = join(HARNESS_DIR, 'scores', 'eval-scores.json');

function loadManifest() {
  const yaml = readFileSync(MANIFEST, 'utf8');
  const cases = [];
  const match = yaml.match(/^cases:\s*\n([\s\S]*?)(?:\n\w|\n$)/);
  if (!match) return [];
  for (const line of match[1].split('\n')) {
    const m = line.match(/^\s+-\s+(.+)/);
    if (m) cases.push(m[1].trim());
  }
  return cases;
}

function loadEvalCase(name) {
  const path = join(HARNESS_DIR, 'evals', 'cases', name);
  try {
    const content = readFileSync(path, 'utf8');
    const fmMatch = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)/);
    if (!fmMatch) return null;
    const frontmatter = {};
    for (const line of fmMatch[1].split('\n')) {
      const [key, ...valParts] = line.split(':');
      if (key && valParts.length > 0) {
        frontmatter[key.trim()] = valParts.join(':').trim();
      }
    }
    return { frontmatter, prompt: fmMatch[2].trim() };
  } catch {
    return null;
  }
}

function runEvalCase(name) {
  const evalCase = loadEvalCase(name);
  if (!evalCase) return { name, type: 'unknown', result: 'fail', error: 'could not load' };

  // Run Claude with the eval prompt and capture result
  // For now, simulate by running with --print flag or a test harness
  // This is a stub — real implementation would invoke Claude CLI
  return {
    name,
    type: evalCase.frontmatter.type || 'coding',
    result: 'partial', // stub
    prompt: evalCase.prompt,
    expected: evalCase.frontmatter.expected,
  };
}

function recordImplicit(runId, caseName, type, result, buildOk, testPass, tokens, duration) {
  const { mkdirSync } = require('fs');
  const dir = join(HARNESS_DIR, 'signals', 'implicit');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${runId}.json`);
  writeFileSync(path, JSON.stringify({
    run_id: runId,
    task: caseName,
    eval: caseName,
    type,
    result,
    build_ok: buildOk,
    test_pass: testPass,
    tokens_used: tokens || 0,
    duration_seconds: duration || 0,
  }, null, 2));
}

function loadScores() {
  try {
    return JSON.parse(readFileSync(SCORES_FILE, 'utf8'));
  } catch {
    return { version: 1, baseline_established: false, baseline_runs: 0, current: null, history: [], rollback_count: 0 };
  }
}

function saveScores(data) {
  writeFileSync(SCORES_FILE, JSON.stringify(data, null, 2));
}

function run(args) {
  const sub = args[0];

  if (sub === 'run' || !sub) {
    const manifest = loadManifest();
    if (manifest.length === 0) {
      console.log('No eval cases found. Run `rsi eval generate` first.');
      process.exit(0);
    }

    const runId = new Date().toISOString().replace(/[:.]/g, '-');
    const results = [];

    console.log(`Running ${manifest.length} eval case(s)...`);
    for (const caseName of manifest) {
      const r = runEvalCase(caseName);
      results.push(r);
      const icon = r.result === 'pass' ? '✓' : r.result === 'partial' ? '◐' : '✗';
      console.log(`  ${icon} ${caseName} (${r.type})`);
    }

    const scored = results.map(r => ({ name: r.name, type: r.type, result: r.result }));
    const score = weightedScore(scored);
    const scores = loadScores();

    const entry = {
      run_id: runId,
      timestamp: Date.now(),
      results: scored,
      score,
    };

    scores.history.push(entry);
    scores.current = score;

    if (!scores.baseline_established && scores.baseline_runs < 2) {
      scores.baseline_runs++;
      if (scores.baseline_runs === 2) scores.baseline_established = true;
    }

    saveScores(scores);

    // Record implicit signals
    for (const r of results) {
      recordImplicit(runId, r.name, r.type, r.result, true, r.result !== 'fail', 0, 0);
    }

    console.log(`\nWeighted score: ${score.weighted}`);
    console.log(`Type scores: coding=${score.typeScores.coding}, research=${score.typeScores.research}, review=${score.typeScores.review}`);
    console.log(`Baseline runs: ${scores.baseline_runs}/2`);
    process.exit(0);
  }

  if (sub === 'score') {
    const scores = loadScores();
    if (scores.history.length === 0) {
      console.log('No eval runs recorded yet.');
      process.exit(0);
    }
    console.log(`Baseline established: ${scores.baseline_established}`);
    console.log(`Baseline runs: ${scores.baseline_runs}/2`);
    console.log(`Current score: ${JSON.stringify(scores.current)}`);
    console.log(`History: ${scores.history.length} run(s)`);
    for (const h of scores.history) {
      console.log(`  [${h.run_id}] weighted=${h.score.weighted}`);
    }
    process.exit(0);
  }

  console.error('Usage: rsi eval run | score');
  process.exit(1);
}

module.exports = { run };
