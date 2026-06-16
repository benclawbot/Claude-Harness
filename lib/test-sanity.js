/**
 * lib/test-sanity.js
 * Verify harness directory structure is intact
 */

const { readdirSync, statSync } = require('fs');
const { join } = require('path');

const EXPECTED = [
  'CLAUDE.md',
  'harness.config.json',
  'harness.md',
  'mutator.md',
  'rollback.md',
  'prompts/',
  'prompts/system.md',
  'prompts/task/',
  'prompts/task/coding.md',
  'prompts/task/research.md',
  'prompts/task/review.md',
  'prompts/agent/',
  'prompts/agent/planner.md',
  'prompts/agent/code-reviewer.md',
  'tools/',
  'tools/default.yaml',
  'tools/hooks.yaml',
  'workflows/',
  'workflows/default.yaml',
  'workflows/task-types/',
  'workflows/task-types/coding.yaml',
  'workflows/task-types/research.yaml',
  'workflows/task-types/review.yaml',
  'strategies/',
  'strategies/mutator-prompt.md',
  'strategies/rollback-trigger.md',
  'evals/',
  'evals/eval-manifest.yaml',
  'evals/cases/',
  'signals/',
  'signals/explicit/',
  'signals/implicit/',
  'history/',
  'history/mutations/',
  'scores/',
  'scores/eval-scores.json',
  'lib/',
  'lib/config.js',
  'lib/evidence.js',
  'lib/frozen-invariants.js',
  'lib/gate-guard.js',
  'lib/mutation-state.js',
  'lib/path-utils.js',
  'lib/reviewer.js',
  'bin/',
];

function run(args) {
  const harnessDir = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
  let ok = true;
  const missing = [];

  for (const item of EXPECTED) {
    const fullPath = join(harnessDir, item);
    try {
      const s = statSync(fullPath);
      if (item.endsWith('/') && !s.isDirectory()) {
        console.error(`FAIL: ${item} is not a directory`);
        ok = false;
      }
    } catch {
      console.error(`FAIL: ${item} is missing`);
      missing.push(item);
      ok = false;
    }
  }

  if (ok) {
    console.log('PASS: Harness structure is intact');
    process.exit(0);
  } else {
    console.error(`FAIL: ${missing.length} missing item(s)`);
    process.exit(1);
  }
}

module.exports = { run };
