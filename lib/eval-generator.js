/**
 * lib/eval-generator.js
 * Extract eval cases from ~/.claude/history.jsonl
 */

const { readFileSync, readdirSync, writeFileSync } = require('fs');
const { join } = require('path');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const HISTORY_FILE = join(process.env.HOME || process.env.USERPROFILE, '.claude', 'history.jsonl');
const MANIFEST = join(HARNESS_DIR, 'evals', 'eval-manifest.yaml');
const CASES_DIR = join(HARNESS_DIR, 'evals', 'cases');

const TYPE_KEYWORDS = {
  coding:   ['fix', 'implement', 'add', 'refactor', 'write code', 'bug', 'create', 'build', 'make'],
  research: ['search', 'find', 'research', 'how', 'what', 'why', 'explain', 'lookup', 'find'],
  review:   ['review', 'check', 'audit', 'security', 'refactor', 'review code', 'analyze'],
};

function classify(text) {
  const lower = text.toLowerCase();
  let best = 'coding';
  let bestScore = 0;
  for (const [type, keywords] of Object.entries(TYPE_KEYWORDS)) {
    let score = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      best = type;
    }
  }
  return best;
}

function normalize(text) {
  return text.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
}

function isSimilar(a, b, threshold = 0.8) {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return true;
  // Simple overlap check
  const wordsA = new Set(na.split(' ').filter(w => w.length > 3));
  const wordsB = new Set(nb.split(' ').filter(w => w.length > 3));
  if (wordsA.size === 0 || wordsB.size === 0) return false;
  const overlap = [...wordsA].filter(w => wordsB.has(w)).length;
  return overlap / Math.max(wordsA.size, wordsB.size) >= threshold;
}

function run(args) {
  let history;
  try {
    const content = readFileSync(HISTORY_FILE, 'utf8');
    history = content.split('\n').filter(Boolean).map(line => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
  } catch (e) {
    console.error(`Cannot read history: ${e.message}`);
    process.exit(1);
  }

  const seen = [];
  const cases = [];

  for (const entry of history) {
    const text = entry.display || '';
    if (text.length < 10 || text.startsWith('/')) continue; // skip short or slash commands

    const dup = seen.find(s => isSimilar(s, text));
    if (dup) continue;

    seen.push(text);
    const type = classify(text);
    const safeName = text.slice(0, 40).replace(/[^a-z0-9]/gi, '-').toLowerCase();
    const filename = `${type}-${safeName.slice(0, 30)}.md`;
    const casePath = join(CASES_DIR, filename);

    const frontmatter = `---
type: ${type}
expected: "Generated from history — fill in expected outcome
---
`;

    writeFileSync(casePath, frontmatter + text + '\n');
    cases.push(filename);
  }

  // Update manifest
  const manifestLines = ['# Eval Manifest', '', 'version: 1', `updated: ${new Date().toISOString()}`, '', 'cases:'];
  for (const c of cases) {
    manifestLines.push(`  - ${c}`);
  }
  writeFileSync(MANIFEST, manifestLines.join('\n'));

  console.log(`Generated ${cases.length} eval case(s) in evals/cases/`);
  console.log(`Updated evals/eval-manifest.yaml`);
  process.exit(0);
}

module.exports = { run };
