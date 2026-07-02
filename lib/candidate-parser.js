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

  // Split into per-candidate blocks. Anything before the first "Candidate N:"
  // marker is treated as preamble and discarded.
  const parts = output.split(/^Candidate\s+\d+\s*:/m);
  if (parts.length < 2) return null;

  for (const block of parts.slice(1)) {
    const fileMatch = block.match(/^\s*file\s*:\s*(\S+)\s*$/m);
    if (!fileMatch) continue;

    const plausMatch = block.match(/^\s*plausibility\s*:\s*([0-9]+(?:\.[0-9]+)?)/m);
    const plausibility = plausMatch ? parseFloat(plausMatch[1]) : 0;

    if (plausibility < threshold) {
      // Below threshold — keep looking; another candidate might qualify.
      continue;
    }

    const whyMatch = block.match(/^\s*why\s*:\s*(.+?)\s*$/m);
    const why = whyMatch ? whyMatch[1].trim() : '';

    // Content extraction: prefer a ```content fence, then a generic ``` fence,
    // then a --- ... --- delimited block. If none of those, use the rest of
    // the candidate block (minus metadata lines).
    let content = '';

    const fenceContent = block.match(/```content\s*\n([\s\S]*?)```/);
    const fenceGeneric = block.match(/```[a-zA-Z]*\s*\n([\s\S]*?)```/);
    const sepBlock = block.match(/^---\s*\n([\s\S]*?)\n---\s*$/m);

    if (fenceContent) {
      content = fenceContent[1];
    } else if (fenceGeneric) {
      content = fenceGeneric[1];
    } else if (sepBlock) {
      content = sepBlock[1];
    } else {
      // Fall back to lines that aren't metadata.
      const lines = block.split('\n').filter(l => !/^\s*(file|why|plausibility)\s*:/i.test(l));
      content = lines.join('\n').trim();
    }

    return {
      file: fileMatch[1].trim(),
      plausibility,
      why,
      content: content.replace(/\n+$/, '\n'), // normalize trailing newline
    };
  }

  return null;
}

module.exports = { parseCandidate, PLAUSIBILITY_THRESHOLD };