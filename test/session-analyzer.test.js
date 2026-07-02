const assert = require('node:assert/strict');
const test = require('node:test');
const { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

// Force the analyzer module to use a fresh temp HARNESS_DIR before requiring it.
const harnessDir = mkdtempSync(join(tmpdir(), 'rsi-analyzer-'));
mkdirSync(join(harnessDir, 'signals', 'implicit'), { recursive: true });
mkdirSync(join(harnessDir, 'signals', 'sessions'), { recursive: true });
mkdirSync(join(harnessDir, 'signals', 'corrections'), { recursive: true });
process.env.RSI_DIR = harnessDir;

// Require AFTER setting RSI_DIR so the constants resolve against the temp dir.
const { run: runAnalyzer, writeDerivedSignals, IMPLICIT_KEEP } = require('../lib/session-analyzer');

test.after(() => {
  rmSync(harnessDir, { recursive: true, force: true });
});

function fakeSignals(count = 3) {
  return Array.from({ length: count }, (_, i) => ({
    signal: `theme_${i}`,
    value: 0.5,
    recommendation: `fix thing ${i}`,
  }));
}

test('writes patterns-{ts}.json plus a latest.json mirror', () => {
  const signals = fakeSignals(2);
  writeDerivedSignals(signals, false, null);

  const files = readdirSync(join(harnessDir, 'signals', 'implicit'));
  const patterns = files.filter(f => f.startsWith('patterns-') && f.endsWith('.json'));
  assert.ok(patterns.length >= 1, `expected at least 1 patterns file, got: ${files.join(',')}`);
  assert.ok(existsSync(join(harnessDir, 'signals', 'implicit', 'latest.json')), 'latest.json should exist');

  const latest = JSON.parse(readFileSync(join(harnessDir, 'signals', 'implicit', 'latest.json'), 'utf8'));
  assert.equal(latest.signals.length, 2);
  assert.equal(latest.signals[0].signal, 'theme_0');
});

test('rotation keeps only the N most recent history files', () => {
  const implicitDir = join(harnessDir, 'signals', 'implicit');
  // Pre-seed N+5 fake history files. The seed needs to look like analyzer
  // output, but rotation only cares about the filename pattern.
  for (let i = 0; i < IMPLICIT_KEEP + 5; i++) {
    // Sort-friendly names: increasing ts so files[0..N-1] survive.
    const name = `patterns-${String(i).padStart(15, '0')}.json`;
    writeFileSync(join(implicitDir, name), '{}');
  }
  // Add one more via writeDerivedSignals to trigger rotation.
  writeDerivedSignals(fakeSignals(1), false, null);

  const after = readdirSync(implicitDir)
    .filter(f => f.startsWith('patterns-') && f.endsWith('.json'))
    .sort();

  // IMPLICIT_KEEP history files + 1 newest from writeDerivedSignals
  assert.ok(after.length <= IMPLICIT_KEEP, `expected <= ${IMPLICIT_KEEP} history files, got ${after.length}`);
  // The oldest seeded files must have been deleted.
  assert.ok(!after.includes('patterns-000000000000000.json'));
  // latest.json is always kept and not counted in the rotation limit.
  assert.ok(readdirSync(implicitDir).includes('latest.json'));
});

test('analyzer emits structured events when given a logger', () => {
  const captured = [];
  const { makeLogger } = require('../lib/logger');
  const log = makeLogger({ cycleId: 'test-cycle', sinks: [(l) => captured.push(l)] });

  runAnalyzer(['--dry-run'], log);

  const events = captured.map(l => JSON.parse(l).event);
  assert.ok(events.includes('analyzer_started'), `expected analyzer_started, got: ${events.join(',')}`);
  assert.ok(events.includes('analyzer_signals_read'), `expected analyzer_signals_read, got: ${events.join(',')}`);
  // Every emitted record must carry the same cycleId.
  for (const line of captured) {
    assert.equal(JSON.parse(line).cycleId, 'test-cycle');
  }
});