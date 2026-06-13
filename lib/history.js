/**
 * lib/history.js
 * Show mutation history
 */

const { readFileSync } = require('fs');
const { join } = require('path');
const { execFileSync } = require('child_process');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const SCORES_FILE = join(HARNESS_DIR, 'scores', 'eval-scores.json');

function gitLog() {
  try {
    const out = execFileSync('git', ['-C', HARNESS_DIR, 'log', '--oneline', '--format=%h %s'], { encoding: 'utf8', stdio: 'pipe' });
    return out.split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

function run(args) {
  const scores = JSON.parse(readFileSync(SCORES_FILE, 'utf8'));
  const log = gitLog();

  console.log('=== RSI Mutation History ===');
  console.log(`Rollback count: ${scores.rollback_count || 0}`);
  console.log(`Total eval runs: ${scores.history.length}`);
  console.log(`Baseline established: ${scores.baseline_established}`);
  console.log('');

  console.log('=== Git Commits ===');
  for (const line of log) {
    console.log(`  ${line}`);
  }

  console.log('');
  console.log('=== Eval Score History ===');
  for (const h of scores.history) {
    console.log(`  [${h.run_id}] weighted=${h.score.weighted} coding=${h.score.typeScores.coding} research=${h.score.typeScores.research} review=${h.score.typeScores.review}`);
  }

  process.exit(0);
}

module.exports = { run };
