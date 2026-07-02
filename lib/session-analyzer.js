/**
 * lib/session-analyzer.js
 * Nightly analysis of session signals to generate pattern-based implicit signals.
 * Reads all session signals and corrections, identifies patterns, writes derived signals.
 *
 * Usage:
 *   node session-analyzer.js        — analyze and generate pattern signals
 *   node session-analyzer.js --dry-run  — show analysis without writing files
 */

const { readFileSync, readdirSync, writeFileSync, mkdirSync, unlinkSync } = require('fs');
const { join } = require('path');
const { makeLogger } = require('./logger');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const SESSIONS_DIR = join(HARNESS_DIR, 'signals', 'sessions');
const CORRECTIONS_DIR = join(HARNESS_DIR, 'signals', 'corrections');
const IMPLICIT_DIR = join(HARNESS_DIR, 'signals', 'implicit');

// Keep the last N history files in signals/implicit/. The most recent
// run is also mirrored to latest.json so consumers don't need to glob
// the directory to find the freshest pattern set.
const IMPLICIT_KEEP = 30;

// --- Read all JSON files in a directory ---

function readDir(dir) {
  const results = [];
  try {
    const files = readdirSync(dir);
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      try {
        const content = readFileSync(join(dir, file), 'utf8');
        results.push({ file, data: JSON.parse(content) });
      } catch { /* skip unreadable files */ }
    }
  } catch { /* dir doesn't exist */ }
  return results;
}

// --- Pattern analysis ---

function analyzeSessions(sessions) {
  const errors = [];
  const corrections = [];
  const taskTypes = { coding: 0, research: 0, review: 0, unknown: 0 };
  const sentiments = { positive: 0, neutral: 0, negative: 0 };
  const durations = [];
  const toolCounts = [];

  for (const { data } of sessions) {
    errors.push(...(data.errors || []));
    corrections.push(...(data.corrections || []));
    taskTypes[data.task_type] = (taskTypes[data.task_type] || 0) + 1;
    sentiments[data.sentiment] = (sentiments[data.sentiment] || 0) + 1;
    if (data.duration_seconds) durations.push(data.duration_seconds);
    if (data.tool_count) toolCounts.push(data.tool_count);
  }

  return { errors, corrections, taskTypes, sentiments, durations, toolCounts };
}

function analyzeCorrections(corrections) {
  // `corrections` is a flat array of strings — produced by analyzeSessions
  // (which spreads each session's data.corrections) and, in run(), by
  // the same spread over the dedicated correction-file records.
  const themes = {};
  for (const c of corrections) {
    if (typeof c !== 'string') continue;
    const key = c.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().slice(0, 50);
    themes[key] = (themes[key] || 0) + 1;
  }
  return themes;
}

function analyzeErrors(errors) {
  const hotspots = {};
  for (const e of errors) {
    const key = e.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().slice(0, 50);
    hotspots[key] = (hotspots[key] || 0) + 1;
  }
  return hotspots;
}

// --- Generate derived signals ---

function generateSignals(analysis, isDryRun) {
  const signals = [];
  const { errors, corrections, taskTypes, sentiments, durations, toolCounts } = analysis;

  // Error hotspot signal
  const errorHotspots = analyzeErrors(errors);
  const topErrors = Object.entries(errorHotspots)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .filter(([, count]) => count >= 2);

  if (topErrors.length > 0) {
    signals.push({
      signal: 'error_hotspot',
      value: Math.min(topErrors.reduce((s, [, c]) => s + c, 0) / topErrors.length / 10, 1),
      count: topErrors.length,
      examples: topErrors.map(([e, c]) => `${e} (${c}×)`),
      recommendation: 'Investigate recurring error patterns — consider timeout increases, dependency checks, or workflow changes',
    });
  }

  // Correction theme signal
  const correctionThemes = analyzeCorrections(corrections);
  const topCorrections = Object.entries(correctionThemes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .filter(([, count]) => count >= 2);

  if (topCorrections.length > 0) {
    signals.push({
      signal: 'correction_theme',
      value: Math.min(topCorrections.reduce((s, [, c]) => s + c, 0) / topCorrections.length / 10, 1),
      count: topCorrections.length,
      examples: topCorrections.map(([c, n]) => `${c} (${n}×)`),
      recommendation: 'Address repeated user corrections — consider prompt edits, different approach, or more design upfront',
    });
  }

  // Sentiment signal
  const totalSent = Object.values(sentiments).reduce((a, b) => a + b, 0);
  if (totalSent > 0) {
    const negRatio = (sentiments.negative || 0) / totalSent;
    if (negRatio >= 0.3) {
      signals.push({
        signal: 'negative_sentiment',
        value: negRatio,
        recommendation: 'High negative sentiment detected — review recent changes for friction points',
      });
    }
  }

  // Speed/duration signal
  if (durations.length > 0) {
    const avgDuration = durations.reduce((a, b) => a + b, 0) / durations.length;
    const maxDuration = Math.max(...durations);
    if (maxDuration > 300) { // > 5 min
      signals.push({
        signal: 'slow_session',
        value: Math.min(avgDuration / 600, 1),
        avg_seconds: Math.round(avgDuration),
        max_seconds: maxDuration,
        recommendation: 'Long-running sessions detected — consider breaking tasks into smaller steps',
      });
    }
  }

  // Token waste signal (from high tool count)
  if (toolCounts.length > 0) {
    const avgTools = toolCounts.reduce((a, b) => a + b, 0) / toolCounts.length;
    if (avgTools > 50) {
      signals.push({
        signal: 'high_tool_count',
        value: Math.min(avgTools / 100, 1),
        avg_tools: Math.round(avgTools),
        recommendation: 'High tool usage per session — consider more focused prompts to reduce round-trips',
      });
    }
  }

  // Task type distribution signal
  const typeEntries = Object.entries(taskTypes).filter(([, v]) => v > 0);
  if (typeEntries.length > 0) {
    signals.push({
      signal: 'task_type_distribution',
      value: 0.5,
      breakdown: Object.fromEntries(typeEntries),
      recommendation: 'Task type mix — use to weight eval scoring appropriately',
    });
  }

  return signals;
}

// --- Write derived signals to implicit/ ---

function writeDerivedSignals(signals, isDryRun, logger = null) {
  if (signals.length === 0) {
    console.log('No patterns found — no signals generated.');
    if (logger) logger.info('analyzer_no_patterns', {});
    return;
  }

  const ts = Date.now();
  const filename = `patterns-${ts}.json`;
  const payload = {
    timestamp: ts,
    source: 'session-analyzer',
    signals,
  };

  if (isDryRun) {
    console.log(`[DRY RUN] Would write ${signals.length} signals to signals/implicit/${filename}`);
    console.log(JSON.stringify(payload, null, 2));
    if (logger) logger.info('analyzer_dry_run', { count: signals.length, would_write: filename });
    return;
  }

  ensureDir(IMPLICIT_DIR);
  writeFileSync(join(IMPLICIT_DIR, filename), JSON.stringify(payload, null, 2));

  // Mirror to latest.json so consumers have a stable pointer to the
  // most recent pattern set without scanning the directory.
  writeFileSync(join(IMPLICIT_DIR, 'latest.json'), JSON.stringify(payload, null, 2));

  const rotated = rotateImplicitFiles(IMPLICIT_KEEP);
  console.log(`Wrote ${signals.length} pattern signals to signals/implicit/${filename} (rotated ${rotated} old files)`);
  if (logger) {
    logger.info('analyzer_signals_written', {
      count: signals.length,
      file: filename,
      rotated_old_files: rotated,
      implicit_dir_keep: IMPLICIT_KEEP,
    });
  }
}

function ensureDir(dir) {
  try { mkdirSync(dir, { recursive: true }); } catch { /* exists */ }
}

// Keep only the N most recent patterns-*.json files. Older ones are deleted
// in chronological order. Returns the count removed for observability.
function rotateImplicitFiles(keep) {
  let files;
  try {
    files = readdirSync(IMPLICIT_DIR)
      .filter(f => f.startsWith('patterns-') && f.endsWith('.json'))
      .sort();
  } catch { return 0; }
  const remove = Math.max(0, files.length - keep);
  let removed = 0;
  for (let i = 0; i < remove; i++) {
    try { unlinkSync(join(IMPLICIT_DIR, files[i])); removed++; } catch { /* */ }
  }
  return removed;
}

// --- Main ---

function run(args, logger = null) {
  const isDryRun = args.includes('--dry-run') || args.includes('-n');

  if (logger) logger.info('analyzer_started', { dry_run: isDryRun });

  console.log('Analyzing session signals...');
  const sessions = readDir(SESSIONS_DIR);
  const correctionRecords = readDir(CORRECTIONS_DIR);

  console.log(`  Sessions: ${sessions.length}`);
  console.log(`  Corrections: ${correctionRecords.length}`);
  if (logger) logger.info('analyzer_signals_read', {
    sessions: sessions.length,
    correction_files: correctionRecords.length,
  });

  if (sessions.length === 0 && correctionRecords.length === 0) {
    console.log('No session or correction signals found — nothing to analyze.');
    if (logger) logger.info('analyzer_nothing_to_analyze', {});
    return { signals: [], analysis: null };
  }

  const analysis = analyzeSessions(sessions);

  // Also fold in the dedicated correction records from signals/corrections/.
  // Previously these were read but never analyzed, so the theme count was
  // effectively zero even with hundreds of records on disk.
  let foldedCorrectionStrings = 0;
  for (const { data } of correctionRecords) {
    if (Array.isArray(data.corrections)) {
      analysis.corrections.push(...data.corrections);
      foldedCorrectionStrings += data.corrections.length;
    }
  }
  if (logger) logger.info('analyzer_corrections_folded', {
    from_files: foldedCorrectionStrings,
    total_corrections: analysis.corrections.length,
  });

  const signals = generateSignals(analysis, isDryRun);

  console.log(`\nPatterns found: ${signals.length}`);
  for (const s of signals) {
    console.log(`  [${s.signal}] value=${s.value?.toFixed(2) || 'n/a'} — ${s.recommendation}`);
  }
  if (logger) {
    logger.info('analyzer_patterns_generated', {
      count: signals.length,
      types: signals.map(s => s.signal),
    });
  }

  writeDerivedSignals(signals, isDryRun, logger);
  return { signals, analysis };
}

module.exports = { run, writeDerivedSignals, rotateImplicitFiles, IMPLICIT_KEEP };
