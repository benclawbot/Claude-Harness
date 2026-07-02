/**
 * lib/candidate-parser.js
 * Parse Claude's mutator output into a single, apply-able candidate.
 *
 * Expected format from the strategy prompt:
 *
 *   Candidate 1:
 *     file: prompts/system.md
 *     plausibility: 0.8
 *     why: addresses error hotspot in implicit signals
 *
 *     ```content
 *     <full new file content>
 *     ```
 *
 * The parser is tolerant: it accepts either a ```content ... ``` fence,
 * a ``` ... ``` fence without a language tag, or a content block delimited
 * by --- ... --- lines. It returns the first candidate whose plausibility
 * meets the threshold (default 0.6) and whose file path is non-empty.
 */

const PLAUSIBILITY_THRESHOLD = 0.6;

function parseCandidate(output, options = {}) {
  if (typeof output !== 'string' || output.length === 0) return null;
  const threshold = options.threshold ?? PLAUSIBILITY_THRESHOLD;

  // Try the strict structured format first: `Candidate N:` blocks each
  // containing `file:`, `plausibility:`, and a fenced content block.
  const strict = parseStructured(output, threshold);
  if (strict) return strict;

  // Fall back to lenient extraction when Claude writes in a freer style
  // (markdown analysis + a fenced block somewhere). The applier still
  // rejects unsafe paths, so this is safe to broaden.
  return parseLenient(output, threshold);
}

function parseStructured(output, threshold) {
  const parts = output.split(/^Candidate\s+\d+\s*:/m);
  if (parts.length < 2) return null;

  for (const block of parts.slice(1)) {
    const fileMatch = block.match(/^\s*file\s*:\s*(\S+)\s*$/m);
    if (!fileMatch) continue;

    const plausMatch = block.match(/^\s*plausibility\s*:\s*([0-9]+(?:\.[0-9]+)?)/m);
    const plausibility = plausMatch ? parseFloat(plausMatch[1]) : 0;
    if (plausibility < threshold) continue;

    const whyMatch = block.match(/^\s*why\s*:\s*(.+?)\s*$/m);
    const why = whyMatch ? whyMatch[1].trim() : '';

    const content = extractContent(block);
    if (!content) continue;

    return {
      file: fileMatch[1].trim(),
      plausibility,
      why,
      content: content.replace(/\n+$/, '\n'),
    };
  }
  return null;
}

function parseLenient(output, threshold) {
  // Look for any fenced code block with substantial content. Reject blocks
  // that look like they're just analysis snippets (under 80 chars).
  const fences = [...output.matchAll(/```(?:[a-zA-Z]*)?\s*\n([\s\S]*?)```/g)];
  for (const m of fences) {
    const content = m[1];
    if (content.length < 80) continue;

    // Try to extract a plausible file path from the surrounding text.
    // Look for a path under one of the mutable roots within ~400 chars
    // before the fence.
    const fenceIdx = m.index;
    const beforeText = output.slice(Math.max(0, fenceIdx - 400), fenceIdx);
    const pathMatch = beforeText.match(/(?:^|[\s`'"*_>])(prompts|tools|workflows|strategies)\/[a-zA-Z0-9._/-]+\.[a-z]+/);
    if (!pathMatch) continue;
    // pathMatch[0] includes the leading boundary char (backtick, etc.).
    // Slice from the first char of the path root to drop it.
    const filePath = pathMatch[0].replace(/^[\s`'"*_>]/, '');

    // Look for an explicit plausibility if Claude offered one. Default
    // to threshold (so it qualifies) when no number is present.
    const plausMatch = output.match(/plausibility\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)/i);
    const plausibility = plausMatch ? parseFloat(plausMatch[1]) : threshold;

    const whyMatch = output.match(/\bwhy\s*[:=]\s*([^\n.]+)/i);
    const why = whyMatch ? whyMatch[1].trim() : '';

    return {
      file: filePath.trim(),
      plausibility,
      why,
      content: content.replace(/\n+$/, '\n'),
    };
  }
  return null;
}

function extractContent(block) {
  const fenceContent = block.match(/```content\s*\n([\s\S]*?)```/);
  if (fenceContent) return fenceContent[1];
  const fenceGeneric = block.match(/```[a-zA-Z]*\s*\n([\s\S]*?)```/);
  if (fenceGeneric) return fenceGeneric[1];
  const sepBlock = block.match(/^---\s*\n([\s\S]*?)\n---\s*$/m);
  if (sepBlock) return sepBlock[1];
  const lines = block.split('\n').filter(l => !/^\s*(file|why|plausibility)\s*:/i.test(l));
  return lines.join('\n').trim();
}

module.exports = { parseCandidate, PLAUSIBILITY_THRESHOLD };