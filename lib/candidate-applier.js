/**
 * lib/candidate-applier.js
 * Validate and apply a parsed candidate to disk. Snapshots prior content
 * so the mutator can revert cleanly on rollback.
 *
 * Safety: candidates may only target files under prompts/, tools/,
 * workflows/, or strategies/. Protected paths (per harness.config.json)
 * are always rejected. Absolute paths and `..` traversal are rejected.
 *
 * Frozen invariants are also in protectedPaths — even though they live
 * outside the mutable roots (evals/, scores/), the protected check is a
 * second line of defense if the policy ever changes.
 */

const { existsSync, readFileSync, writeFileSync, unlinkSync, mkdirSync } = require('fs');
const { join, dirname } = require('path');
const { loadConfig } = require('./config');
const { matchesAnyGlob, toPosix } = require('./path-utils');

const MUTABLE_ROOTS = ['prompts/', 'tools/', 'workflows/', 'strategies/'];

function validatePath(rawFile) {
  if (typeof rawFile !== 'string' || rawFile.length === 0) {
    return { ok: false, reason: 'file is empty or not a string' };
  }

  // Reject absolute paths (POSIX and Windows drive-letter forms).
  if (rawFile.startsWith('/') || /^[A-Za-z]:[\\/]/.test(rawFile)) {
    return { ok: false, reason: `path must be relative to harness root: ${rawFile}` };
  }

  // Reject path traversal.
  if (rawFile.includes('..')) {
    return { ok: false, reason: `path traversal not allowed: ${rawFile}` };
  }

  const posix = toPosix(rawFile);

  // Must be under one of the mutable roots.
  const inMutableRoot = MUTABLE_ROOTS.some(root => posix === root.slice(0, -1) || posix.startsWith(root));
  if (!inMutableRoot) {
    return { ok: false, reason: `path must be under prompts/, tools/, workflows/, or strategies/: ${posix}` };
  }

  // Reject protected paths.
  const config = loadConfig();
  if (matchesAnyGlob(posix, config.protectedPaths)) {
    return { ok: false, reason: `path is in protected list: ${posix}` };
  }

  return { ok: true, normalized: posix };
}

// Apply a candidate. Returns { ok, path, previousContent, previousExists, bytes }
// on success, or { ok: false, reason } on rejection. The previousContent +
// previousExists fields let the mutator restore the file exactly if the
// cycle ends in rollback.
function applyCandidate(candidate, harnessDir) {
  const validation = validatePath(candidate.file);
  if (!validation.ok) {
    return { ok: false, reason: validation.reason };
  }

  const fullPath = join(harnessDir, validation.normalized);

  let previousContent = null;
  let previousExists = false;
  if (existsSync(fullPath)) {
    previousContent = readFileSync(fullPath, 'utf8');
    previousExists = true;
  }

  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, candidate.content);

  return {
    ok: true,
    path: validation.normalized,
    previousContent,
    previousExists,
    bytes: Buffer.byteLength(candidate.content, 'utf8'),
  };
}

// Revert a previous apply by restoring the snapshot. If the file did not
// exist before the mutation, delete the new file.
function revertCandidate(applyResult, harnessDir) {
  const fullPath = join(harnessDir, applyResult.path);
  if (applyResult.previousExists) {
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, applyResult.previousContent);
  } else {
    try { unlinkSync(fullPath); } catch { /* already gone */ }
  }
}

module.exports = { applyCandidate, revertCandidate, validatePath, MUTABLE_ROOTS };