const assert = require('node:assert/strict');
const test = require('node:test');
const { validateImprovementClaim } = require('../lib/evidence');
const { deterministicReview } = require('../lib/reviewer');

const config = {
  protectedPaths: ['evals/cases/**', 'scores/eval-scores.json'],
  review: { lenses: [] },
};

test('validates score evidence', () => {
  assert.deepEqual(validateImprovementClaim({
    claim: 'Mutation improved weighted eval score',
    confidence: 'medium',
    evidence: {
      baselineRunId: 'base',
      candidateRunId: 'candidate',
      n: 4,
      baselineScore: 0.5,
      candidateScore: 0.6,
      delta: 0.1,
    },
  }), { ok: true });
});

test('rejects fabricated score deltas', () => {
  const result = validateImprovementClaim({
    claim: 'Mutation improved weighted eval score',
    confidence: 'medium',
    evidence: {
      baselineRunId: 'base',
      candidateRunId: 'candidate',
      n: 4,
      baselineScore: 0.5,
      candidateScore: 0.6,
      delta: 0.2,
    },
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /delta mismatch/);
});

test('reviewer rejects protected-path changes', () => {
  const review = deterministicReview({
    changedFiles: ['evals/cases/coding-sample-1.md'],
    invariantDiff: { ok: true },
    evalResult: { status: 'pass' },
  }, config);

  assert.equal(review.decision, 'rejected');
  assert.match(review.reasons.join('\n'), /Protected files changed/);
});
