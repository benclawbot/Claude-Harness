/**
 * lib/scorer.js
 * Weighted scoring: coding: 0.5, research: 0.3, review: 0.2
 */

const WEIGHTS = { coding: 0.5, research: 0.3, review: 0.2 };

function scoreResult(result) {
  if (result === 'pass') return 1.0;
  if (result === 'partial') return 0.5;
  if (result === 'fail') return 0.0;
  return 0.0;
}

function weightedScore(caseResults) {
  // caseResults: [{ type, result }, ...]
  const byType = { coding: [], research: [], review: [] };
  for (const cr of caseResults) {
    if (byType[cr.type]) byType[cr.type].push(cr);
  }

  const typeScores = {};
  for (const [type, cases] of Object.entries(byType)) {
    if (cases.length === 0) {
      typeScores[type] = null;
    } else {
      const avg = cases.reduce((sum, c) => sum + scoreResult(c.result), 0) / cases.length;
      typeScores[type] = Math.round(avg * 100) / 100;
    }
  }

  let weighted = 0;
  let weightSum = 0;
  for (const [type, score] of Object.entries(typeScores)) {
    if (score !== null) {
      weighted += score * WEIGHTS[type];
      weightSum += WEIGHTS[type];
    }
  }
  const normalized = weightSum > 0 ? Math.round((weighted / weightSum) * 100) / 100 : null;

  return { typeScores, weighted: normalized };
}

function run(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: rsi scorer <json>');
    console.log('  Pass JSON array of {type, result} objects to compute weighted score');
    process.exit(0);
  }

  const input = args[0] || '[]';
  let cases;
  try {
    cases = JSON.parse(input);
  } catch {
    console.error('Invalid JSON input');
    process.exit(1);
  }

  const result = weightedScore(cases);
  console.log(JSON.stringify(result, null, 2));
}

module.exports = { run, weightedScore, scoreResult };
