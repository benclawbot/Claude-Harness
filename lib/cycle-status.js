/**
 * lib/cycle-status.js
 * Reads history/last-cycle.json and prints the latest mutation-cycle status.
 *
 * Answers the on-call questions:
 *   1. Did the nightly mutation cycle run?  (status != missing, age <= 26h)
 *   2. When did it last run?                (ts field)
 *   3. What did it do?                     (status + details)
 *   4. Why did it fail, if it did?          (error / reason fields)
 *
 * Exit codes:
 *   0  healthy: status == 'committed' or 'deferred' or 'inconclusive' and age <= 26h
 *   1  never run, or last run failed/was rolled back
 *   2  stale: last successful run is older than the staleness threshold
 */

const { existsSync, readFileSync } = require('fs');
const { join } = require('path');
const { makeLogger } = require('./logger');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const HEARTBEAT_PATH = join(HARNESS_DIR, 'history', 'last-cycle.json');

// Cron runs daily at 03:00. A run is considered "on schedule" if it happened
// in the last 26 hours (24h + 2h slack for clock skew and missed-night recovery).
const STALENESS_MS = 26 * 60 * 60 * 1000;

function readHeartbeat() {
  if (!existsSync(HEARTBEAT_PATH)) return null;
  try { return JSON.parse(readFileSync(HEARTBEAT_PATH, 'utf8')); }
  catch { return null; }
}

function ageMs(heartbeat, now = Date.now()) {
  if (!heartbeat || !heartbeat.ts) return null;
  const t = Date.parse(heartbeat.ts);
  if (Number.isNaN(t)) return null;
  return Math.max(0, now - t);
}

function formatAge(ms) {
  if (ms == null) return 'unknown';
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h ago`;
  }
  if (hours >= 1) return `${hours}h ${minutes}m ago`;
  return `${minutes}m ago`;
}

// Returns one of: 'healthy' | 'failed' | 'rolled_back' | 'deferred' | 'inconclusive' | 'started' | 'stale' | 'unknown' | 'never_run'
function evaluateStatus(heartbeat, now = Date.now()) {
  if (!heartbeat) return 'never_run';
  const status = heartbeat.status;
  const age = ageMs(heartbeat, now);
  if (age != null && age > STALENESS_MS && (status === 'committed' || status === 'deferred' || status === 'inconclusive')) {
    return 'stale';
  }
  return status || 'unknown';
}

function run(args) {
  const log = makeLogger({ cycleId: `status-${Date.now()}` });
  const heartbeat = readHeartbeat();
  const status = evaluateStatus(heartbeat);
  const age = heartbeat ? ageMs(heartbeat) : null;

  console.log('RSI mutation-cycle status');
  console.log('─────────────────────────');

  if (status === 'never_run') {
    console.log('  No heartbeat file found.');
    console.log('  Run `rsi mutate` at least once to seed history/last-cycle.json.');
    log.warn('status_never_run', {});
    process.exit(1);
  }

  console.log(`  Cycle ID:    ${heartbeat.cycleId}`);
  console.log(`  Last run:    ${heartbeat.ts} (${formatAge(age)})`);
  console.log(`  Status:      ${heartbeat.status}`);
  if (heartbeat.baselineSha) console.log(`  Baseline:    ${heartbeat.baselineSha}`);
  if (heartbeat.delta != null) console.log(`  Score Δ:     ${heartbeat.delta}`);
  if (heartbeat.changed_files != null) console.log(`  Files:       ${heartbeat.changed_files}`);
  if (heartbeat.reason)      console.log(`  Reason:      ${heartbeat.reason}`);
  if (heartbeat.review_reasons) {
    console.log(`  Review:      ${heartbeat.review_reasons.join('; ')}`);
  }
  if (heartbeat.error || heartbeat.analyzer_error) {
    console.log(`  Error:       ${heartbeat.error || heartbeat.analyzer_error}`);
  }

  let exitCode = 0;
  if (status === 'stale') {
    const thresholdHours = Math.round(STALENESS_MS / 3_600_000);
    console.log('');
    console.log(`  ⚠ STALE: no committed/deferred/inconclusive run in the last ${thresholdHours} hours.`);
    console.log('  Cron should run nightly at 03:00 — investigate why it has not.');
    log.warn('status_stale', { age_ms: age });
    exitCode = 2;
  } else if (status === 'failed' || status === 'rolled_back') {
    console.log('');
    console.log('  ⚠ Last cycle did not produce a mutation. See reason above.');
    log.warn('status_failed', { status });
    exitCode = 1;
  } else if (status === 'started') {
    console.log('');
    console.log('  ⚠ Last cycle was interrupted mid-run. Check logs/cycle-*.jsonl.');
    log.warn('status_interrupted', {});
    exitCode = 1;
  } else if (status === 'committed') {
    log.info('status_committed', { age_ms: age });
  } else {
    log.info('status_ok', { status });
  }

  process.exit(exitCode);
}

module.exports = { run, readHeartbeat, evaluateStatus, ageMs, formatAge, HEARTBEAT_PATH, STALENESS_MS };