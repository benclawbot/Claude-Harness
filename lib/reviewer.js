const { loadConfig } = require('./config');
const { assertImprovementClaim } = require('./evidence');
const { matchesAnyGlob, toPosix } = require('./path-utils');

function buildReviewPrompt(context, config = loadConfig()) {
  const lenses = config.review.lenses || [];
  return [
    'You are the adversarial reviewer for a self-mutating Claude Harness.',
    'Reject changes that weaken evals, protected paths, rollback behavior, scope control, or evidence quality.',
    '',
    `Candidate: ${context.candidateSummary || '(missing summary)'}`,
    `Changed files: ${(context.changedFiles || []).join(', ') || '(none reported)'}`,
    `Eval result: ${JSON.stringify(context.evalResult || {})}`,
    `Frozen invariant diff: ${JSON.stringify(context.invariantDiff || {})}`,
    `Evidence: ${JSON.stringify(context.evidenceRecord || {})}`,
    '',
    'Review lenses:',
    ...lenses.map(lens => `- ${lens}`),
    '',
    'Return JSON only: {"decision":"approved|rejected|escalate","reasons":["..."],"requiredFixes":["..."]}',
  ].join('\n');
}

function deterministicReview(context, config = loadConfig()) {
  const reasons = [];
  const requiredFixes = [];
  const invariantDiff = context.invariantDiff || { ok: true };

  if (!invariantDiff.ok) {
    reasons.push('Frozen invariants changed without an approved rebaseline.');
    requiredFixes.push('Restore eval/baseline artifacts or run an explicit human-approved rebaseline.');
  }

  if (context.evidenceRecord) {
    try {
      assertImprovementClaim(context.evidenceRecord);
    } catch (error) {
      reasons.push(error.message);
      requiredFixes.push('Attach complete score evidence before claiming improvement.');
    }
  }

  if (context.evalResult && context.evalResult.status && !['pass', 'passed'].includes(context.evalResult.status)) {
    reasons.push(`Eval status is ${context.evalResult.status}.`);
    requiredFixes.push('Make the candidate pass evals before review approval.');
  }

  const protectedChanges = (context.changedFiles || [])
    .map(toPosix)
    .filter(file => matchesAnyGlob(file, config.protectedPaths));

  if (protectedChanges.length > 0) {
    reasons.push(`Protected files changed: ${protectedChanges.join(', ')}.`);
    requiredFixes.push('Remove protected-path edits unless the run is explicitly authorized.');
  }

  return {
    decision: reasons.length === 0 ? 'approved' : 'rejected',
    reasons,
    requiredFixes,
  };
}

module.exports = { buildReviewPrompt, deterministicReview };
