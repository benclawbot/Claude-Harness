const assert = require('node:assert/strict');
const test = require('node:test');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

// Force cycle-status to use a fresh temp HARNESS_DIR before requiring it.
const harnessDir = mkdtempSync(join(tmpdir(), 'rsi-status-'));
mkdirSync(join(harnessDir, 'history'), { recursive: true });
process.env.RSI_DIR = harnessDir;

const { evaluateStatus, ageMs, formatAge, readHeartbeat, HEARTBEAT_PATH, STALENESS_MS } = require('../lib/cycle-status');

test.after(() => {
  rmSync(harnessDir, { recursive: true, force: true });
});

function writeBeat(content) {
  writeFileSync(HEARTBEAT_PATH, JSON.stringify(content, null, 2));
}

test('evaluateStatus returns never_run when no heartbeat exists', () => {
  try { require('node:fs').unlinkSync(HEARTBEAT_PATH); } catch { /* */ }
  assert.equal(evaluateStatus(null), 'never_run');
  assert.equal(evaluateStatus(readHeartbeat()), 'never_run');
});

test('evaluateStatus returns the recorded status for fresh entries', () => {
  writeBeat({ cycleId: 'c1', status: 'committed', ts: new Date().toISOString() });
  assert.equal(evaluateStatus(readHeartbeat()), 'committed');
});

test('evaluateStatus returns stale when last successful run is older than threshold', () => {
  const longAgo = new Date(Date.now() - STALENESS_MS - 60_000).toISOString();
  writeBeat({ cycleId: 'old', status: 'deferred', ts: longAgo });
  assert.equal(evaluateStatus(readHeartbeat()), 'stale');
});

test('evaluateStatus does not mark failures as stale (they are still failures)', () => {
  const longAgo = new Date(Date.now() - STALENESS_MS - 60_000).toISOString();
  writeBeat({ cycleId: 'old-fail', status: 'failed', ts: longAgo });
  // failed is not in the success set, so evaluateStatus returns the status directly.
  assert.equal(evaluateStatus(readHeartbeat()), 'failed');
});

test('ageMs returns null for missing or invalid ts', () => {
  assert.equal(ageMs(null), null);
  assert.equal(ageMs({}), null);
  assert.equal(ageMs({ ts: 'not-a-date' }), null);
});

test('ageMs computes positive milliseconds for past timestamps', () => {
  const beat = { ts: new Date(Date.now() - 60_000).toISOString() };
  const ms = ageMs(beat);
  assert.ok(ms >= 60_000 && ms < 65_000, `expected ~60000ms, got ${ms}`);
});

test('formatAge renders friendly strings', () => {
  assert.match(formatAge(5 * 60_000), /^[0-9]+m ago$/);
  assert.match(formatAge(2 * 3_600_000 + 17 * 60_000), /^[0-9]+h [0-9]+m ago$/);
  assert.match(formatAge(2 * 86_400_000 + 3 * 3_600_000), /^[0-9]+d [0-9]+h ago$/);
  assert.equal(formatAge(null), 'unknown');
});