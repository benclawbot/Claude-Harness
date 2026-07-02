const assert = require('node:assert/strict');
const test = require('node:test');
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

// Use a fresh temp HARNESS_DIR for these tests so config + path validation
// resolve against an isolated tree. Copy the real harness.config.json so
// loadConfig() (called by validatePath) can read protectedPaths etc.
const harnessDir = mkdtempSync(join(tmpdir(), 'rsi-applier-'));
mkdirSync(join(harnessDir, 'prompts'), { recursive: true });
mkdirSync(join(harnessDir, 'tools'), { recursive: true });
mkdirSync(join(harnessDir, 'workflows'), { recursive: true });
mkdirSync(join(harnessDir, 'strategies'), { recursive: true });
copyFileSync(join(__dirname, '..', 'harness.config.json'), join(harnessDir, 'harness.config.json'));
process.env.RSI_DIR = harnessDir;

const { applyCandidate, revertCandidate, validatePath, MUTABLE_ROOTS } = require('../lib/candidate-applier');

test.after(() => {
  rmSync(harnessDir, { recursive: true, force: true });
});

function makeCandidate(file, content) {
  return { file, content, plausibility: 0.9, why: 'test' };
}

test('validatePath accepts files under mutable roots', () => {
  for (const root of MUTABLE_ROOTS) {
    const r = validatePath(`${root}foo.md`);
    assert.equal(r.ok, true, `${root} should be accepted`);
    assert.equal(r.normalized, `${root}foo.md`);
  }
});

test('validatePath rejects absolute POSIX paths', () => {
  const r = validatePath('/etc/passwd');
  assert.equal(r.ok, false);
  assert.match(r.reason, /relative to harness root/);
});

test('validatePath rejects absolute Windows paths', () => {
  const r = validatePath('C:\\Windows\\System32\\drivers\\etc\\hosts');
  assert.equal(r.ok, false);
  assert.match(r.reason, /relative to harness root/);
});

test('validatePath rejects path traversal', () => {
  const r = validatePath('prompts/../../../etc/passwd');
  assert.equal(r.ok, false);
  assert.match(r.reason, /traversal/);
});

test('validatePath rejects paths outside mutable roots', () => {
  for (const file of ['README.md', 'evals/eval-manifest.yaml', 'scores/eval-scores.json', 'lib/mutator.js']) {
    const r = validatePath(file);
    assert.equal(r.ok, false, `${file} should be rejected`);
    assert.match(r.reason, /mutable roots|prompts\/|tools\/|workflows\/|strategies\//);
  }
});

test('validatePath rejects protected paths', () => {
  // tools/hooks.yaml is in protectedPaths
  const r = validatePath('tools/hooks.yaml');
  assert.equal(r.ok, false);
  assert.match(r.reason, /protected/);
});

test('applyCandidate writes a new file and snapshots absence', () => {
  const result = applyCandidate(makeCandidate('prompts/new-file.md', '# new'), harnessDir);
  assert.equal(result.ok, true);
  assert.equal(result.path, 'prompts/new-file.md');
  assert.equal(result.previousExists, false);
  assert.equal(result.previousContent, null);
  assert.equal(result.bytes, 5);
  assert.equal(readFileSync(join(harnessDir, 'prompts/new-file.md'), 'utf8'), '# new');
});

test('applyCandidate overwrites an existing file and snapshots prior content', () => {
  const path = join(harnessDir, 'prompts/existing.md');
  writeFileSync(path, '# old');

  const result = applyCandidate(makeCandidate('prompts/existing.md', '# new'), harnessDir);
  assert.equal(result.ok, true);
  assert.equal(result.previousExists, true);
  assert.equal(result.previousContent, '# old');
  assert.equal(readFileSync(path, 'utf8'), '# new');
});

test('revertCandidate restores prior content', () => {
  const path = join(harnessDir, 'prompts/revert-me.md');
  writeFileSync(path, '# original');

  const applyResult = applyCandidate(makeCandidate('prompts/revert-me.md', '# mutated'), harnessDir);
  assert.equal(readFileSync(path, 'utf8'), '# mutated');

  revertCandidate(applyResult, harnessDir);
  assert.equal(readFileSync(path, 'utf8'), '# original');
});

test('revertCandidate deletes a newly-created file', () => {
  const applyResult = applyCandidate(makeCandidate('prompts/just-created.md', '# temp'), harnessDir);
  const path = join(harnessDir, 'prompts/just-created.md');
  assert.ok(existsSync(path));

  revertCandidate(applyResult, harnessDir);
  assert.equal(existsSync(path), false);
});

test('applyCandidate rejects and returns no side effects', () => {
  const result = applyCandidate(makeCandidate('evals/eval-manifest.yaml', 'tampered'), harnessDir);
  assert.equal(result.ok, false);
  assert.match(result.reason, /mutable roots|prompts\/|tools\/|workflows\/|strategies\//);
  assert.equal(result.bytes, undefined);
  // No file should have been written.
  assert.equal(existsSync(join(harnessDir, 'evals/eval-manifest.yaml')), false);
});

test('applyCandidate creates parent directories that do not exist', () => {
  const result = applyCandidate(
    makeCandidate('strategies/nested/dir/foo.md', '# nested'),
    harnessDir,
  );
  assert.equal(result.ok, true);
  assert.equal(readFileSync(join(harnessDir, 'strategies/nested/dir/foo.md'), 'utf8'), '# nested');
});