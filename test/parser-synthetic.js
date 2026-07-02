// Smoke test: feed the parser a realistic Claude output and verify it extracts
// the right fields. Run with `node test/parser-synthetic.js`.
const { parseCandidate } = require('../lib/candidate-parser');

const synthetic = `Based on the recent signals, I propose the following mutation:

Candidate 1:
  file: prompts/system.md
  plausibility: 0.75
  why: 3 implicit signals cite error hotspot in error handling guidance

\`\`\`content
# Claude Code System Prompt

You are Claude Code, Anthropic's official CLI for Claude.

## Error handling

When a tool call fails, retry once with backoff. If still failing, surface the error to the user with the full stack trace and your attempted remediation.

## Tone

Warm, direct, kind. Push back when wrong, but with empathy.
\`\`\`

If this candidate is acceptable, please confirm.`;

const parsed = parseCandidate(synthetic);
console.log(JSON.stringify(parsed, null, 2));

if (!parsed) {
  console.error('FAILED: parser returned null');
  process.exit(1);
}
if (parsed.file !== 'prompts/system.md') {
  console.error(`FAILED: file mismatch: ${parsed.file}`);
  process.exit(1);
}
if (parsed.plausibility !== 0.75) {
  console.error(`FAILED: plausibility mismatch: ${parsed.plausibility}`);
  process.exit(1);
}
if (!parsed.content.includes('Claude Code System Prompt')) {
  console.error('FAILED: content missing expected text');
  process.exit(1);
}
console.log('OK');