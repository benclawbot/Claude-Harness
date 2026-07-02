const assert = require('node:assert/strict');
const test = require('node:test');
const { parseCandidate, PLAUSIBILITY_THRESHOLD } = require('../lib/candidate-parser');

test('parses a well-formed candidate with ```content fence', () => {
  const out = parseCandidate(`Preamble line.
Candidate 1:
  file: prompts/system.md
  plausibility: 0.8
  why: addresses error hotspot

\`\`\`content
# Replacement content
Line 2.
\`\`\`
`);
  assert.ok(out);
  assert.equal(out.file, 'prompts/system.md');
  assert.equal(out.plausibility, 0.8);
  assert.match(out.why, /error hotspot/);
  assert.match(out.content, /Replacement content/);
  assert.match(out.content, /Line 2\./);
});

test('parses a generic ``` fence without language tag', () => {
  const out = parseCandidate(`Candidate 1:
  file: strategies/foo.md
  plausibility: 0.7

\`\`\`
# content
\`\`\`
`);
  assert.ok(out);
  assert.equal(out.file, 'strategies/foo.md');
  assert.equal(out.plausibility, 0.7);
  assert.match(out.content, /# content/);
});

test('parses a --- delimited block', () => {
  const out = parseCandidate(`Candidate 1:
  file: workflows/run.md
  plausibility: 0.6
---
# new workflow content
line two
---
`);
  assert.ok(out);
  assert.equal(out.file, 'workflows/run.md');
  assert.equal(out.plausibility, 0.6);
  assert.match(out.content, /new workflow content/);
});

test('skips candidates below plausibility threshold and picks the next', () => {
  const out = parseCandidate(`Candidate 1:
  file: prompts/a.md
  plausibility: 0.3
  content-x

Candidate 2:
  file: prompts/b.md
  plausibility: 0.9
  content-y
`);
  assert.ok(out);
  assert.equal(out.file, 'prompts/b.md');
  assert.equal(out.plausibility, 0.9);
});

test('returns null when no candidate qualifies', () => {
  const out = parseCandidate(`Candidate 1:
  file: prompts/a.md
  plausibility: 0.2
---
junk
---
`);
  assert.equal(out, null);
});

test('returns null for DEFER output', () => {
  const out = parseCandidate(`DEFER — no qualifying candidate`);
  assert.equal(out, null);
});

test('returns null for empty or non-string input', () => {
  assert.equal(parseCandidate(''), null);
  assert.equal(parseCandidate(null), null);
  assert.equal(parseCandidate(undefined), null);
});

test('threshold option overrides default', () => {
  const out = parseCandidate(`Candidate 1:
  file: prompts/a.md
  plausibility: 0.5
---
x
---
`, { threshold: 0.4 });
  assert.ok(out);
  const out2 = parseCandidate(`Candidate 1:
  file: prompts/a.md
  plausibility: 0.5
---
x
---
`, { threshold: 0.6 });
  assert.equal(out2, null);
});

test('default threshold matches documented constant', () => {
  assert.equal(PLAUSIBILITY_THRESHOLD, 0.6);
});

test('normalizes trailing newlines on content', () => {
  const out = parseCandidate(`Candidate 1:
  file: prompts/a.md
  plausibility: 0.8
\`\`\`content
content
\`\`\``);
  assert.ok(out);
  // Exactly one trailing newline, not three.
  assert.match(out.content, /\n$/);
  assert.doesNotMatch(out.content, /\n\n\n$/);
});

test('lenient fallback extracts from markdown-style output with a fenced block', () => {
  const out = parseCandidate(`**What changed and why**

\`prompts/task/coding.md\` is the highest-leverage target — 78% of recent
sessions are coding, and the top three correction themes ("nos" 212×,
"less" 94×, "verify" 140×) all map to gaps in the coding task prompt.

\`\`\`
# Coding Task Prompt

## Verify before claiming done
Run the tests. Read the output. Don't reason about what should happen —
observe what does happen.

## Honor explicit "no" constraints
When the user says "no X", that means no X. Don't include X "for safety."
\`\`\`
`);
  assert.ok(out);
  assert.equal(out.file, 'prompts/task/coding.md');
  assert.match(out.content, /Coding Task Prompt/);
  assert.match(out.content, /Verify before claiming done/);
});

test('lenient fallback extracts explicit plausibility', () => {
  const out = parseCandidate(`I propose changing \`prompts/foo.md\`:

plausibility: 0.7

\`\`\`
# new content for the prompts/foo.md file
this is a substantial replacement that goes on for many lines
to ensure the parser sees enough content to treat this as a real
candidate rather than a tiny code snippet example in prose.
\`\`\`
`);
  assert.ok(out);
  assert.equal(out.file, 'prompts/foo.md');
  assert.equal(out.plausibility, 0.7);
});

test('lenient fallback rejects blocks without a mutable-root path', () => {
  const out = parseCandidate(`Here's the new content for the manifest:

\`\`\`
# evals/eval-manifest.yaml
cases:
  - foo.md
\`\`\`
`);
  // Path under evals/ is NOT a mutable root, so lenient should refuse.
  assert.equal(out, null);
});

test('lenient fallback rejects tiny snippets', () => {
  const out = parseCandidate(`Touch \`prompts/foo.md\`:

\`\`\`
tiny
\`\`\`
`);
  assert.equal(out, null);
});