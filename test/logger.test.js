const assert = require('node:assert/strict');
const test = require('node:test');
const { mkdtempSync, readFileSync, rmSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { makeLogger } = require('../lib/logger');

function captureStdout(fn) {
  const buf = [];
  const orig = process.stdout.write.bind(process.stdout);
  process.stdout.write = (chunk) => { buf.push(String(chunk)); return true; };
  try { fn(); } finally { process.stdout.write = orig; }
  return buf.join('');
}

test('emits one JSON object per line with required fields', () => {
  const lines = [];
  const log = makeLogger({ cycleId: 'test-1', sinks: [(l) => lines.push(l)] });
  log.info('event_one', { foo: 'bar' });
  log.warn('event_two', { n: 42 });

  assert.equal(lines.length, 2);
  const a = JSON.parse(lines[0]);
  const b = JSON.parse(lines[1]);

  for (const r of [a, b]) {
    assert.equal(r.cycleId, 'test-1');
    assert.ok(typeof r.ts === 'string' && r.ts.length > 0);
    assert.ok(['info', 'warn', 'error', 'debug'].includes(r.level));
    assert.ok(typeof r.event === 'string');
  }

  assert.equal(a.event, 'event_one');
  assert.equal(a.level, 'info');
  assert.equal(a.foo, 'bar');
  assert.equal(b.event, 'event_two');
  assert.equal(b.level, 'warn');
  assert.equal(b.n, 42);
});

test('child contexts inherit cycleId and merge fields', () => {
  const lines = [];
  const log = makeLogger({
    cycleId: 'parent-1',
    context: { component: 'mutator' },
    sinks: [(l) => lines.push(l)],
  });
  const child = log.child({ phase: 'gating' });
  child.info('gate_check', { passed: true });

  const record = JSON.parse(lines[0]);
  assert.equal(record.cycleId, 'parent-1');
  assert.equal(record.component, 'mutator');   // from parent context
  assert.equal(record.phase, 'gating');          // from child context
  assert.equal(record.event, 'gate_check');
  assert.equal(record.passed, true);
});

test('per-call fields override context fields', () => {
  const lines = [];
  const log = makeLogger({
    cycleId: 'c',
    context: { phase: 'init' },
    sinks: [(l) => lines.push(l)],
  });
  log.info('transition', { phase: 'gating' });

  const record = JSON.parse(lines[0]);
  assert.equal(record.phase, 'gating');
});

test('a broken sink does not prevent other sinks from emitting', () => {
  const lines = [];
  const log = makeLogger({
    cycleId: 'c',
    sinks: [
      () => { throw new Error('boom'); },
      (l) => lines.push(l),
    ],
  });
  log.info('survived', {});
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).event, 'survived');
});

test('writes to file when file path is supplied', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rsi-log-'));
  try {
    const file = join(dir, 'cycle.jsonl');
    const log = makeLogger({ cycleId: 'disk-1', sinks: [(l) => { /* swallow stdout */ }] });
    // Re-create with explicit file sink to exercise the file-only path.
    const { appendFileSync } = require('node:fs');
    const fileOnly = makeLogger({
      cycleId: 'disk-1',
      sinks: [(l) => appendFileSync(file, l)],
    });
    fileOnly.info('first', { n: 1 });
    fileOnly.warn('second', { n: 2 });

    const content = readFileSync(file, 'utf8');
    const records = content.trim().split('\n').map(l => JSON.parse(l));
    assert.equal(records.length, 2);
    assert.equal(records[0].event, 'first');
    assert.equal(records[1].event, 'second');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('default stdout sink produces machine-parseable lines', () => {
  const captured = captureStdout(() => {
    const log = makeLogger({ cycleId: 'default-out' });
    log.info('hello', { world: true });
  });
  const record = JSON.parse(captured.trim());
  assert.equal(record.event, 'hello');
  assert.equal(record.world, true);
  assert.equal(record.cycleId, 'default-out');
});