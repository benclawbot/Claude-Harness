/**
 * lib/signal-store.js
 * Signal CRUD: write/read explicit and implicit signals
 */

const { readFileSync, writeFileSync, readdirSync } = require('fs');
const { join, dirname } = require('path');
const { execSync } = require('child_process');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');

function explicitDir()  { return join(HARNESS_DIR, 'signals', 'explicit'); }
function implicitDir() { return join(HARNESS_DIR, 'signals', 'implicit'); }

function writeExplicitSignal(signal) {
  const { mkdirSync } = require('fs');
  mkdirSync(explicitDir(), { recursive: true });
  const ts = Date.now();
  const filename = `${ts}.json`;
  const path = join(explicitDir(), filename);
  writeFileSync(path, JSON.stringify({ ...signal, timestamp: ts }, null, 2));
  return path;
}

function readSignals(type) {
  const dir = type === 'explicit' ? explicitDir() : implicitDir();
  let files;
  try {
    files = readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  } catch {
    return [];
  }
  return files.map(f => {
    try {
      return JSON.parse(readFileSync(join(dir, f), 'utf8'));
    } catch {
      return null;
    }
  }).filter(Boolean);
}

function run(args) {
  // args come from CLI as: ['--task', 'x', '--signal', 'y', '--value', '0.8']
  // CLI strips the "signal add" prefix
  const parsed = { flags: {} };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--task')       parsed.task   = args[++i];
    else if (args[i] === '--signal') parsed.signal = args[++i];
    else if (args[i] === '--value')  parsed.value  = parseFloat(args[++i]);
    else if (args[i] === '--note')   parsed.note   = args[++i];
    else if (args[i] === 'add' || args[i] === 'list') { /* ignore subcommand */ }
    else parsed.flags[args[i]] = true;
  }

  if (parsed.task && parsed.signal && parsed.value !== undefined) {
    const path = writeExplicitSignal({
      task: parsed.task,
      signal: parsed.signal,
      value: parsed.value,
      note: parsed.note || null,
    });
    console.log(`Signal written: ${path}`);
    process.exit(0);
  }

  // Default: show list
  const explicit = readSignals('explicit');
  const implicit = readSignals('implicit');

  if (explicit.length === 0 && implicit.length === 0) {
    console.log('No signals recorded.');
    process.exit(0);
  }

  console.log('=== Explicit Signals ===');
  for (const s of explicit) {
    console.log(`  [${new Date(s.timestamp).toISOString()}] ${s.task} / ${s.signal} = ${s.value}${s.note ? ` — "${s.note}"` : ''}`);
  }

  console.log('=== Implicit Signals ===');
  for (const s of implicit) {
    console.log(`  [${s.run_id}] ${s.task} / ${s.eval} — result: ${s.result}, build: ${s.build_ok}, tests: ${s.test_pass}`);
  }
  process.exit(0);
}

module.exports = { run, writeExplicitSignal, readSignals };
