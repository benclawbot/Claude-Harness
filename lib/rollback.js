/**
 * lib/rollback.js
 * Rollback to previous git state
 */

const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const { execFileSync } = require('child_process');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const SCORES_FILE = join(HARNESS_DIR, 'scores', 'eval-scores.json');

function gitTags() {
  const out = execFileSync('git', ['-C', HARNESS_DIR, 'tag', '-l'], { encoding: 'utf8' });
  return out.split('\n').map(t => t.trim()).filter(Boolean).sort();
}

function gitResetHard(tag) {
  execFileSync('git', ['-C', HARNESS_DIR, 'reset', '--hard', tag], { stdio: 'inherit' });
}

function loadScores() {
  return JSON.parse(readFileSync(SCORES_FILE, 'utf8'));
}

function saveScores(data) {
  writeFileSync(SCORES_FILE, JSON.stringify(data, null, 2));
}

function run(args) {
  const sub = args[0];

  if (sub === '--list' || sub === 'list') {
    const tags = gitTags().filter(t => t.startsWith('mutate-'));
    if (tags.length === 0) {
      console.log('No mutation tags found.');
      process.exit(0);
    }
    console.log('Available mutation tags:');
    for (const t of tags) console.log(`  ${t}`);
    process.exit(0);
  }

  if (sub === '--to') {
    const tag = args[1];
    if (!tag) {
      console.error('Usage: rsi rollback --to <tag>');
      process.exit(1);
    }
    const tags = gitTags();
    if (!tags.includes(tag)) {
      console.error(`Tag not found: ${tag}`);
      process.exit(1);
    }
    gitResetHard(tag);
    const scores = loadScores();
    scores.rollback_count = (scores.rollback_count || 0) + 1;
    saveScores(scores);
    console.log(`Rolled back to ${tag}. Rollback count: ${scores.rollback_count}`);
    process.exit(0);
  }

  // Default: rollback to previous mutation
  const tags = gitTags().filter(t => t.startsWith('mutate-'));
  if (tags.length < 2) {
    console.error('No previous mutation found to rollback to.');
    process.exit(1);
  }
  const prev = tags[tags.length - 2]; // second-to-last
  gitResetHard(prev);
  const scores = loadScores();
  scores.rollback_count = (scores.rollback_count || 0) + 1;
  saveScores(scores);
  console.log(`Rolled back to ${prev}. Rollback count: ${scores.rollback_count}`);
  process.exit(0);
}

module.exports = { run };
