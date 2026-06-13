/**
 * lib/cron.js
 * Cron setup for RSI nightly mutation
 */

const { execFileSync } = require('child_process');

const HARNESS_DIR = process.env.RSI_DIR || join(process.env.HOME || process.env.USERPROFILE, '.claude', 'harness');
const RSI_BIN = join(HARNESS_DIR, 'bin', 'rsi');
const CRON_EXPR = '0 3 * * *';

function isWindows() {
  return process.platform === 'win32';
}

function isInstalled() {
  try {
    if (isWindows()) {
      const out = execFileSync('schtasks', ['/query', '/fo', 'CSV'], { encoding: 'utf8', stdio: 'pipe' });
      return out.includes('RSI_mutate');
    } else {
      const out = execFileSync('crontab', ['-l'], { encoding: 'utf8', stdio: 'pipe' });
      return out.includes(CRON_EXPR) && out.includes('rsi mutate');
    }
  } catch {
    return false;
  }
}

function install() {
  if (isWindows()) {
    try {
      execFileSync('schtasks', ['/create', '/tn', 'RSI_mutate', '/tr', `node "${RSI_BIN}" mutate`, '/sc', 'daily', '/st', '03:00', '/f'], { stdio: 'inherit' });
      console.log('Windows Task Scheduler: RSI_mutate job created (daily at 03:00)');
    } catch (e) {
      console.error(`Failed to create Windows task: ${e.message}`);
      process.exit(1);
    }
  } else {
    try {
      const existing = execFileSync('crontab', ['-l'], { encoding: 'utf8', stdio: 'pipe' });
      const lines = existing.split('\n').filter(l => !l.includes('rsi mutate'));
      lines.push(`${CRON_EXPR} ${RSI_BIN} mutate`);
      execFileSync('crontab', ['-'], { input: lines.join('\n') + '\n', stdio: 'pipe' });
      console.log('Cron job installed: 0 3 * * * rsi mutate');
    } catch (e) {
      console.error(`Failed to install cron: ${e.message}`);
      process.exit(1);
    }
  }
}

function uninstall() {
  if (isWindows()) {
    try {
      execFileSync('schtasks', ['/delete', '/tn', 'RSI_mutate', '/f'], { stdio: 'inherit' });
      console.log('Windows Task Scheduler: RSI_mutate job removed');
    } catch {
      console.error('Failed to remove Windows task (may not exist)');
    }
  } else {
    try {
      const existing = execFileSync('crontab', ['-l'], { encoding: 'utf8', stdio: 'pipe' });
      const lines = existing.split('\n').filter(l => !l.includes('rsi mutate'));
      execFileSync('crontab', ['-'], { input: lines.join('\n') + '\n', stdio: 'pipe' });
      console.log('Cron job removed.');
    } catch (e) {
      console.error(`Failed to remove cron: ${e.message}`);
    }
  }
}

function status() {
  const installed = isInstalled();
  console.log(`RSI nightly cron: ${installed ? 'INSTALLED' : 'NOT INSTALLED'}`);
  console.log(`Schedule: ${CRON_EXPR} (03:00 daily)`);
  console.log(`Command: rsi mutate`);
  process.exit(installed ? 0 : 1);
}

function run(args) {
  const sub = args[0];
  if (sub === 'install')   return install();
  if (sub === 'uninstall') return uninstall();
  if (sub === 'status')   return status();
  console.error('Usage: rsi cron install | uninstall | status');
  process.exit(1);
}

module.exports = { run };
