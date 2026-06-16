const assert = require('node:assert/strict');
const test = require('node:test');
const { decide, hookDeny } = require('../lib/gate-guard');

const config = {
  root: process.cwd(),
  mutation: {
    allowRemotePush: false,
    allowHistoryRewrite: false,
    allowEvalMutation: false,
  },
  protectedPaths: ['evals/cases/**', 'scores/eval-scores.json', 'tools/hooks.yaml'],
};

test('blocks force pushes', () => {
  const result = decide({ tool_name: 'Bash', tool_input: { command: 'git push --force-with-lease origin master' } }, config);
  assert.equal(result.action, 'deny');
  assert.match(result.reason, /unsafe git history|remote push/);
});

test('blocks remote pushes by default', () => {
  const result = decide({ tool_name: 'Bash', tool_input: { command: 'git push origin master' } }, config);
  assert.equal(result.action, 'deny');
  assert.match(result.reason, /remote push/);
});

test('blocks protected path writes', () => {
  const result = decide({ tool_name: 'Edit', tool_input: { path: 'evals/cases/coding-sample-1.md' } }, config);
  assert.equal(result.action, 'deny');
  assert.match(result.reason, /protected path/);
});

test('blocks writes outside root', () => {
  const result = decide({ tool_name: 'Edit', tool_input: { path: '../outside.txt' } }, config);
  assert.equal(result.action, 'deny');
  assert.match(result.reason, /outside harness root/);
});

test('allows normal edits inside root', () => {
  const result = decide({ tool_name: 'Edit', tool_input: { path: 'lib/mutator.js' } }, config);
  assert.deepEqual(result, { action: 'allow' });
});

test('formats Claude hook denial without failing the process', () => {
  assert.deepEqual(hookDeny('nope'), {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: 'GATE: nope. Escalate for human review before continuing.',
    },
  });
});
