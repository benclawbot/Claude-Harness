const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');
const { diffInvariantSnapshots, snapshotInvariants } = require('../lib/frozen-invariants');

test('detects frozen invariant drift', () => {
  const root = mkdtempSync(join(tmpdir(), 'claude-harness-'));
  mkdirSync(join(root, 'evals', 'cases'), { recursive: true });
  writeFileSync(join(root, 'evals', 'cases', 'case.md'), 'before\n');

  const config = {
    root,
    frozenInvariants: ['evals/cases/**'],
    mutation: { allowRebaseline: false },
  };

  const before = snapshotInvariants(config);
  writeFileSync(join(root, 'evals', 'cases', 'case.md'), 'after\n');
  const after = snapshotInvariants(config);

  assert.deepEqual(diffInvariantSnapshots(before, after), {
    ok: false,
    changed: ['evals/cases/case.md'],
    removed: [],
    added: [],
  });
});
