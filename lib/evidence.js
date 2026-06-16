function validateImprovementClaim(record) {
  const evidence = record && record.evidence ? record.evidence : {};
  const missing = [];
  for (const field of ['baselineRunId', 'candidateRunId', 'n', 'baselineScore', 'candidateScore', 'delta']) {
    if (evidence[field] === undefined || evidence[field] === null) missing.push(field);
  }
  if (!record || !record.claim) missing.push('claim');
  if (!record || !record.confidence) missing.push('confidence');
  if (missing.length > 0) return { ok: false, reason: `Missing evidence fields: ${missing.join(', ')}` };

  if (!Number.isFinite(evidence.n) || evidence.n <= 0) {
    return { ok: false, reason: 'Evidence sample size n must be a positive number' };
  }

  const expected = Number((evidence.candidateScore - evidence.baselineScore).toFixed(12));
  const actual = Number(Number(evidence.delta).toFixed(12));
  if (expected !== actual) {
    return { ok: false, reason: `Evidence delta mismatch: expected ${expected}, got ${evidence.delta}` };
  }

  return { ok: true };
}

function assertImprovementClaim(record) {
  const result = validateImprovementClaim(record);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

module.exports = { assertImprovementClaim, validateImprovementClaim };
