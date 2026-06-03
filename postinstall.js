#!/usr/bin/env node

/**
 * ccfg — Post-installation setup script
 *
 * Runs automatically after `npm install -g @perry-lx/ccfg`
 * Ensures the required directories exist and prints usage info.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const CONFIG_DIR = path.join(os.homedir(), '.claude');
const BACKUP_DIR = path.join(CONFIG_DIR, 'backups');

// Colors (cross-platform, no deps)
const colors = {
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[22m`,
  dim: (s) => `\x1b[2m${s}\x1b[22m`,
};

// Detect NO_COLOR / CI
const noColor = process.env.NO_COLOR || !process.stdout.isTTY;

function c(s) {
  if (noColor || !process.stdout.isTTY) return s;
  return colors.cyan(s);
}
function g(s) {
  if (noColor || !process.stdout.isTTY) return s;
  return colors.green(s);
}
function y(s) {
  if (noColor || !process.stdout.isTTY) return s;
  return colors.yellow(s);
}
function b(s) {
  if (noColor || !process.stdout.isTTY) return s;
  return colors.bold(s);
}
function d(s) {
  if (noColor || !process.stdout.isTTY) return s;
  return colors.dim(s);
}

console.log();
console.log(c('  ╔══════════════════════════════════════════════════════╗'));
console.log(c('  ║          ccfg — Claude Code Config Manager          ║'));
console.log(c('  ╚══════════════════════════════════════════════════════╝'));
console.log();

// ── Create directories ──────────────────────
let created = false;

if (!fs.existsSync(CONFIG_DIR)) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  console.log(`  ${g('✓')} Created: ${CONFIG_DIR}`);
  created = true;
}

if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  console.log(`  ${g('✓')} Created: ${BACKUP_DIR}`);
  created = true;
}

if (!created) {
  console.log(`  ${g('✓')} Environment already configured`);
}
console.log();

// ── Check if claude CLI is available ────────
let claudeFound = false;
try {
  const whichCmd = process.platform === 'win32' ? 'where claude.cmd' : 'which claude';
  require('child_process').execSync(whichCmd, { stdio: 'ignore' });
  claudeFound = true;
} catch {
  claudeFound = false;
}

if (!claudeFound) {
  console.log(`  ${y('!')} Claude Code CLI not found in PATH.`);
  console.log(`    Install it first: ${d('npm install -g @anthropic-ai/claude-code')}`);
  console.log(`    Or download from: ${d('https://claude.ai/download')}`);
  console.log();
}

// ── Usage ────────────────────────────────────
console.log(`  ${b('Usage:')}`);
console.log(`    ${d('$')} ccfg list              ${d('List all presets')}`);
console.log(`    ${d('$')} ccfg switch <name>     ${d('Switch to a preset')}`);
console.log(`    ${d('$')} ccfg create <name>     ${d('Save current config as preset')}`);
console.log(`    ${d('$')} ccfg open <name>       ${d('Switch & launch Claude Code')}`);
console.log(`    ${d('$')} ccfg --help            ${d('Show full help')}`);
console.log();

// ── First-time hint ─────────────────────────
const presetsExist =
  fs.existsSync(CONFIG_DIR) &&
  fs
    .readdirSync(CONFIG_DIR)
    .some((f) => f.startsWith('settings.json.') && f !== 'settings.json.bak');

if (!presetsExist && fs.existsSync(path.join(CONFIG_DIR, 'settings.json'))) {
  console.log(`  ${b('Tip:')} Save your current config as a preset:`);
  console.log(`    ${d('$')} ccfg create my-config`);
  console.log();
}

console.log(d('  ──────────────────────────────────────────────────────'));
console.log(d('  Package: @perry-lx/ccfg'));
console.log(d('  License: MIT'));
console.log();
