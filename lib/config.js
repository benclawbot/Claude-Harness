const { readFileSync } = require('fs');
const { join, resolve } = require('path');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const CONFIG_FILE = 'harness.config.json';

function loadConfig() {
  const configPath = join(HARNESS_DIR, CONFIG_FILE);
  const raw = JSON.parse(readFileSync(configPath, 'utf8'));
  return {
    ...raw,
    root: resolve(HARNESS_DIR, raw.root || '.'),
    configPath,
    mutation: {
      allowRemotePush: false,
      allowHistoryRewrite: false,
      allowEvalMutation: false,
      allowRebaseline: false,
      stateFile: 'history/current-mutation.json',
      minImprovement: 0.05,
      maxRegression: -0.03,
      ...(raw.mutation || {}),
    },
    protectedPaths: raw.protectedPaths || [],
    frozenInvariants: raw.frozenInvariants || [],
    review: {
      required: true,
      lenses: [],
      ...(raw.review || {}),
    },
  };
}

module.exports = { CONFIG_FILE, HARNESS_DIR, loadConfig };
