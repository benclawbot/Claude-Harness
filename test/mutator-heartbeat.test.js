const assert = require('node:assert/strict');
const test = require('node:test');
const { mkdtempSync, mkdirSync, readFileSync, rmSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

// Force mutator module to use a fresh temp HARNESS_DIR before requiring it.
const harnessDir = mkdtempSync(join(tmpdir(), 'rsi-mutator-'));
mkdirSync(join(harnessDir, 'history'), { recursive: true });
process.env.RSI_DIR = harnessDir;

const { writeHeartbeat, HEARTBEAT_PATH } = require('../lib/mutator');

test.after(() => {
  rmSync(harnessDir, { recursive: true, force: true });
});

test('writeHeartbeat writes a valid JSON file with required fields', () => {
  writeHeartbeat('mutate-1', 'started', { baselineSha: 'abc123' });
  assert.ok(existsSync(HEARTBEAT_PATH));
  const beat = JSON.parse(readFileSync(HEARTBEAT_PATH, 'utf8'));
  assert.equal(beat.cycleId, 'mutate-1');
  assert.equal(beat.status, 'started');
  assert.equal(beat.baselineSha, 'abc123');
  assert.ok(typeof beat.ts === 'string');
  // ts must be ISO-8601.
  assert.ok(!Number.isNaN(Date.parse(beat.ts)), `ts must be parseable, got: ${beat.ts}`);
});

test('writeHeartbeat overwrites previous content (latest-only semantics)', () => {
  writeHeartbeat('mutate-2', 'committed', { delta: 0.07 });
  const beat = JSON.parse(readFileSync(HEARTBEAT_PATH, 'utf8'));
  assert.equal(beat.cycleId, 'mutate-2');
  assert.equal(beat.status, 'committed');
  assert.equal(beat.delta, 0.07);
});