const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('fs');
const { dirname, join } = require('path');
const { loadConfig } = require('./config');

const INITIAL_STATE = {
  stateVersion: 1,
  phase: 'idle',
  baselineSha: null,
  candidateId: null,
  candidateSummary: null,
  changedFiles: [],
  evalRunId: null,
  gateStatus: 'pending',
  reviewStatus: 'pending',
  nextAction: null,
  updatedAt: null,
};

function statePath(config = loadConfig()) {
  return join(config.root, config.mutation.stateFile);
}

function readMutationState(config = loadConfig()) {
  const file = statePath(config);
  if (!existsSync(file)) return { ...INITIAL_STATE };
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeMutationState(patch, config = loadConfig()) {
  const file = statePath(config);
  mkdirSync(dirname(file), { recursive: true });
  const next = {
    ...readMutationState(config),
    ...patch,
    stateVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

module.exports = { INITIAL_STATE, readMutationState, statePath, writeMutationState };
