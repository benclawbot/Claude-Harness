const { readFileSync } = require('fs');
const { loadConfig } = require('./config');
const { matchesAnyGlob, normalizeRelativePath } = require('./path-utils');

const HISTORY_REWRITE_PATTERNS = [
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+rebase\b/i,
  /\bgit\s+commit\b.*\s--amend\b/i,
  /\bgit\s+push\b.*\s(?:--force|-f|--force-with-lease)\b/i,
  /\bgit\s+branch\s+-D\b/i,
  /\bgit\s+update-ref\b/i,
];

function parseEvent(input) {
  if (!input || !input.trim()) return {};
  return JSON.parse(input);
}

function extractToolName(event) {
  return event.tool_name || event.toolName || event.tool || event.name || '';
}

function extractToolInput(event) {
  return event.tool_input || event.toolInput || event.input || event;
}

function extractCommand(event) {
  const input = extractToolInput(event);
  return input.command || event.command || '';
}

function extractPaths(event) {
  const input = extractToolInput(event);
  return [
    input.path,
    input.file,
    input.target,
    input.paths,
    event.path,
    event.file,
    event.target,
    event.paths,
  ].flatMap(item => {
    if (!item) return [];
    return Array.isArray(item) ? item : [item];
  });
}

function commandWriteTargets(command) {
  const targets = [];
  const redirect = String(command).match(/(?:>|>>)\s*([^\s]+)/g) || [];
  for (const match of redirect) targets.push(match.replace(/^(?:>|>>)\s*/, ''));

  const psWrite = String(command).match(/\b(?:Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Copy-Item)\b[\s\S]*?(?:-Path|-LiteralPath)\s+["']?([^"'\s]+)/gi) || [];
  for (const match of psWrite) {
    const pathMatch = match.match(/(?:-Path|-LiteralPath)\s+["']?([^"'\s]+)/i);
    if (pathMatch) targets.push(pathMatch[1]);
  }

  return targets;
}

function isWriteLikeEvent(event) {
  const name = String(extractToolName(event)).toLowerCase();
  const op = String(event.operation || event.action || '').toLowerCase();
  const command = extractCommand(event);
  return (
    event.write === true ||
    op === 'write' ||
    name.includes('edit') ||
    name.includes('write') ||
    name.includes('apply_patch') ||
    /\b(?:Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Copy-Item)\b/i.test(command) ||
    /(?:>|>>)\s*[^\s]+/.test(command)
  );
}

function decide(event, config = loadConfig()) {
  const command = extractCommand(event);
  if (command) {
    if (!config.mutation.allowHistoryRewrite) {
      const blocked = HISTORY_REWRITE_PATTERNS.find(pattern => pattern.test(command));
      if (blocked) return { action: 'deny', reason: `unsafe git history operation: ${command}` };
    }
    if (!config.mutation.allowRemotePush && /\bgit\s+push\b/i.test(command)) {
      return { action: 'deny', reason: `remote push requires explicit approval: ${command}` };
    }
  }

  if (!isWriteLikeEvent(event)) return { action: 'allow' };

  const paths = [...extractPaths(event), ...commandWriteTargets(command)];
  for (const rawPath of paths) {
    const relative = normalizeRelativePath(config.root, String(rawPath));
    if (relative === null) return { action: 'deny', reason: `write outside harness root: ${rawPath}` };

    if (matchesAnyGlob(relative, config.protectedPaths)) {
      if (matchesAnyGlob(relative, ['evals/**']) && config.mutation.allowEvalMutation) continue;
      return { action: 'deny', reason: `protected path is frozen: ${relative}` };
    }
  }

  return { action: 'allow' };
}

function hookDeny(reason) {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `GATE: ${reason}. Escalate for human review before continuing.`,
    },
  };
}

function main() {
  let event = {};
  try {
    event = parseEvent(readFileSync(0, 'utf8'));
  } catch (error) {
    process.stderr.write(`[gate-guard] ignoring malformed hook input: ${error.message}\n`);
    process.exit(0);
  }

  let result;
  try {
    result = decide(event);
  } catch (error) {
    result = { action: 'deny', reason: `gate config failed closed: ${error.message}` };
  }

  if (result.action === 'deny') {
    process.stdout.write(JSON.stringify(hookDeny(result.reason)));
  }
  process.exit(0);
}

if (require.main === module) main();

module.exports = {
  commandWriteTargets,
  decide,
  extractCommand,
  extractPaths,
  hookDeny,
  isWriteLikeEvent,
  parseEvent,
};
