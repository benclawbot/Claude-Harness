/**
 * lib/eval-runner.js
 * Run all eval cases and produce weighted scores
 */

const { readFileSync, writeFileSync, readdirSync, mkdirSync } = require('fs');
const { join } = require('path');
const { execFileSync } = require('child_process');
const { weightedScore } = require('./scorer');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const MANIFEST_REL = process.env.RSI_EVAL_MANIFEST || 'eval-manifest.yaml';
const MANIFEST = join(HARNESS_DIR, 'evals', MANIFEST_REL);
const SCORES_FILE = join(HARNESS_DIR, 'scores', 'eval-scores.json');

function loadManifest() {
  const yaml = readFileSync(MANIFEST, 'utf8');
  const cases = [];
  const match = yaml.match(/cases:\s*\n([\s\S]*)/);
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

// --- Scoring heuristics per type ---

function scoreCoding(output) {
  if (!output || output.trim().length < 20) return 'fail';
  const hasCode = /```[\s\S]*?```/.test(output) || /^(function|class|const|let|var|import|export|interface|type|def |fn |pub |async |await )/m.test(output);
  const hasFilePath = /\b[a-zA-Z]:\\|\/[a-zA-Z0-9._/-]+\.(js|ts|py|rs|go|java|tsx|jsx|html|css|json|yaml|yml|md)\b/.test(output);
  const hasAction = /\b(add|create|implement|fix|build|make|write|refactor|update|install|run|start|test|commit|push|clone|setup|configure)\b/i.test(output);
  if (hasCode && (hasFilePath || hasAction)) return 'pass';
  if (hasCode || hasFilePath) return 'partial';
  return 'fail';
}

function scoreResearch(output) {
  if (!output || output.trim().length < 50) return 'fail';
  const lines = output.trim().split('\n').filter(l => l.trim().length > 10);
  const hasStructure = lines.length >= 3;
  const hasList = /^[-*•]\s/.test(output) || /^\d+\.\s/.test(output) || /^[A-Z][a-z]+:\s/m.test(output);
  const substantiveLines = lines.filter(l => l.split(' ').length >= 4).length;
  if (hasStructure && hasList && substantiveLines >= 3) return 'pass';
  if (substantiveLines >= 2) return 'partial';
  return 'fail';
}

function scoreReview(output) {
  if (!output || output.trim().length < 50) return 'fail';
  const sections = output.match(/^[A-Z][a-z]+(?:\s[A-Za-z]+)*:\s/gm) || [];
  const hasStructure = sections.length >= 2;
  const substantiveLines = output.trim().split('\n').filter(l => l.trim().length > 20 && l.includes(' ')).length;
  if (hasStructure && substantiveLines >= 4) return 'pass';
  if (substantiveLines >= 2) return 'partial';
  return 'fail';
}

function scoreByType(type, output) {
  switch (type) {
    case 'coding': return scoreCoding(output);
    case 'research': return scoreResearch(output);
    case 'review': return scoreReview(output);
    default: return scoreCoding(output);
  }
}

// --- Run a single eval case via Claude --print ---

function runEvalCase(name) {
  const evalCase = loadEvalCase(name);
  if (!evalCase) return { name, type: 'unknown', result: 'fail', error: 'could not load' };

  const { frontmatter, prompt } = evalCase;
  const type = frontmatter.type || 'coding';

  let output = '';
  let error = null;

  try {
    output = execFileSync('claude', ['--print', '--', prompt], {
      encoding: 'utf8',
      timeout: 120000,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, CLAUDE_NO_SPINNER: '1' },
    });
  } catch (e) {
    error = e.message.slice(0, 120);
    output = e.stdout || '';
  }

  const result = scoreByType(type, output);

  return {
    name,
    type,
    result,
    output: output.slice(0, 200),
    error,
    expected: frontmatter.expected,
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

    // Optional --limit N trims the manifest to the first N cases so callers
    // (notably the mutation cycle) can score a fast subset during a cycle.
    const limitIdx = args.indexOf('--limit');
    const limit = limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) : null;
    const cases = Number.isFinite(limit) && limit > 0 ? manifest.slice(0, limit) : manifest;

    const runId = new Date().toISOString().replace(/[:.]/g, '-');
    const results = [];

    console.log(`Running ${cases.length} eval case(s)...`);
    for (const caseName of cases) {
      const r = runEvalCase(caseName);
      results.push(r);
      const icon = r.result === 'pass' ? '✓' : r.result === 'partial' ? '◐' : '✗';
      const tag = r.error ? ` [${r.error}]` : '';
      console.log(`  ${icon} ${caseName} (${r.type})${tag}`);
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

module.exports = { run, runEvalCase, scoreByType };
