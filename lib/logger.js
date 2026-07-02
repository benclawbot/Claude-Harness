/**
 * lib/logger.js
 * Structured JSON logger for the RSI harness.
 *
 * Emits one JSON object per line (NDJSON / JSONL) so events are machine-parseable
 * for grep/jq, file rotation, and downstream telemetry pipelines.
 *
 * Usage:
 *   const { makeLogger, makeCycleLogger } = require('./logger');
 *
 *   // Standard cycle logger: writes to stdout + logs/cycle-{id}.jsonl + latest.jsonl
 *   const log = makeCycleLogger({ cycleId: 'mutate-1234' });
 *   log.info('cycle_started', { phase: 'generating' });
 *
 *   // Child contexts inherit cycleId and add fields to every event.
 *   const sub = log.child({ component: 'session-analyzer' });
 *   sub.info('read_signals', { count: 174 });
 *
 *   // Bare logger: stdout only, useful for tests or short-lived scripts.
 *   const inline = makeLogger({ cycleId: 'dry-run' });
 *
 *   // Custom sinks (e.g. for tests):
 *   const lines = [];
 *   const test = makeLogger({ cycleId: 't', sinks: [(l) => lines.push(l)] });
 */

const { appendFileSync, mkdirSync, writeFileSync } = require('fs');
const { dirname, join } = require('path');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const LOG_DIR = join(HARNESS_DIR, 'logs');

function defaultStdoutSink(line) {
  process.stdout.write(line);
}

function makeLogger(opts = {}) {
  const cycleId = opts.cycleId || `cycle-${Date.now()}`;
  const context = { ...(opts.context || {}) };
  const sinks = opts.sinks && opts.sinks.length > 0 ? opts.sinks : [defaultStdoutSink];

  function write(level, event, fields) {
    const record = {
      ts: new Date().toISOString(),
      level,
      event,
      cycleId,
      ...context,
      ...fields,
    };
    const line = JSON.stringify(record) + '\n';
    for (const sink of sinks) {
      try { sink(line); } catch { /* a broken sink must not break the others */ }
    }
  }

  function child(extra) {
    return makeLogger({ cycleId, context: { ...context, ...extra }, sinks });
  }

  return {
    cycleId,
    info:  (event, fields) => write('info',  event, fields),
    warn:  (event, fields) => write('warn',  event, fields),
    error: (event, fields) => write('error', event, fields),
    debug: (event, fields) => write('debug', event, fields),
    child,
  };
}

function makeCycleLogger(opts = {}) {
  const cycleId = opts.cycleId || `cycle-${Date.now()}`;
  const sinks = [(line) => process.stdout.write(line)];
  let filePath = null;

  if (opts.logFile !== false) {
    try {
      mkdirSync(LOG_DIR, { recursive: true });
      filePath = join(LOG_DIR, `cycle-${cycleId}.jsonl`);
      // Truncate the per-cycle file on start. The mirror at latest.jsonl is
      // also reset so consumers can tail it for the most recent cycle.
      writeFileSync(filePath, '');
      writeFileSync(join(LOG_DIR, 'latest.jsonl'), '');
      const fp = filePath;
      const mirror = join(LOG_DIR, 'latest.jsonl');
      sinks.push((line) => {
        try { appendFileSync(fp, line); } catch { /* */ }
        try { appendFileSync(mirror, line); } catch { /* */ }
      });
    } catch { filePath = null; }
  } else if (typeof opts.logFile === 'string' && opts.logFile.length > 0) {
    try {
      mkdirSync(dirname(opts.logFile), { recursive: true });
      filePath = opts.logFile;
      const fp = filePath;
      sinks.push((line) => { try { appendFileSync(fp, line); } catch { /* */ } });
    } catch { filePath = null; }
  }

  const logger = makeLogger({ cycleId, sinks });
  return Object.assign(logger, {
    get filePath() { return filePath; },
  });
}

module.exports = { makeLogger, makeCycleLogger, LOG_DIR };