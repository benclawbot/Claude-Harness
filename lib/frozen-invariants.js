const { createHash } = require('crypto');
const { existsSync, readdirSync, readFileSync, statSync } = require('fs');
const { join, relative } = require('path');
const { loadConfig } = require('./config');
const { globToRegExp, toPosix } = require('./path-utils');

function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(name => {
    if (name === '.git' || name === 'node_modules') return [];
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) return walkFiles(full);
    return [full];
  });
}

function hashFile(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function listInvariantFiles(config = loadConfig()) {
  const patterns = config.frozenInvariants.map(globToRegExp);
  return walkFiles(config.root)
    .map(file => ({ file, relative: toPosix(relative(config.root, file)) }))
    .filter(item => patterns.some(pattern => pattern.test(item.relative)))
    .sort((a, b) => a.relative.localeCompare(b.relative));
}

function snapshotInvariants(config = loadConfig()) {
  const hashes = {};
  for (const item of listInvariantFiles(config)) {
    hashes[item.relative] = hashFile(item.file);
  }
  return { version: 1, created_at: new Date().toISOString(), hashes };
}

function diffInvariantSnapshots(before, after) {
  const beforeHashes = before.hashes || {};
  const afterHashes = after.hashes || {};
  const changed = [];
  const removed = [];
  const added = [];
  const all = new Set([...Object.keys(beforeHashes), ...Object.keys(afterHashes)]);

  for (const name of [...all].sort()) {
    if (!(name in afterHashes)) removed.push(name);
    else if (!(name in beforeHashes)) added.push(name);
    else if (beforeHashes[name] !== afterHashes[name]) changed.push(name);
  }

  return {
    ok: changed.length === 0 && removed.length === 0 && added.length === 0,
    changed,
    removed,
    added,
  };
}

function assertInvariantsUnchanged(before, config = loadConfig()) {
  const diff = diffInvariantSnapshots(before, snapshotInvariants(config));
  if (!diff.ok && !config.mutation.allowRebaseline) {
    throw new Error(`Frozen invariant drift detected: ${JSON.stringify(diff)}`);
  }
  return diff;
}

module.exports = {
  assertInvariantsUnchanged,
  diffInvariantSnapshots,
  hashFile,
  listInvariantFiles,
  snapshotInvariants,
};
