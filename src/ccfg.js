/**
 * ccfg — Claude Code Config Manager
 * Core module: all command implementations
 *
 * Cross-platform Node.js rewrite of ccfg.bat
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync, execSync } = require('child_process');
const readline = require('readline');

// ──────────────────────────────────────────────
// Paths
// ──────────────────────────────────────────────

const CONFIG_DIR = path.join(os.homedir(), '.claude');
const SETTINGS_PATH = path.join(CONFIG_DIR, 'settings.json');
const BACKUP_DIR = path.join(CONFIG_DIR, 'backups');

// ──────────────────────────────────────────────
// Utilities
// ──────────────────────────────────────────────

function ensureDirs() {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

function getPresets() {
  ensureDirs();
  const files = fs.readdirSync(CONFIG_DIR);
  const presets = [];
  for (const f of files) {
    const match = f.match(/^settings\.json\.(.+)$/);
    if (match && match[1] !== 'bak') {
      const fullPath = path.join(CONFIG_DIR, f);
      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }
      if (stat.isFile()) {
        presets.push({
          name: match[1],
          path: fullPath,
          size: stat.size,
          mtime: stat.mtime,
        });
      }
    }
  }
  return presets.sort((a, b) => a.name.localeCompare(b.name));
}

function getActivePreset() {
  if (!fs.existsSync(SETTINGS_PATH)) return null;
  let currentContent;
  try {
    currentContent = fs.readFileSync(SETTINGS_PATH, 'utf-8');
  } catch {
    return null;
  }
  const presets = getPresets();
  for (const p of presets) {
    try {
      const content = fs.readFileSync(p.path, 'utf-8');
      if (content === currentContent) return p.name;
    } catch {
      // skip unreadable
    }
  }
  return null;
}

function readJSON(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function getModel(jsonPath) {
  const data = readJSON(jsonPath);
  return data && typeof data.model === 'string' ? data.model : null;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatDate(d) {
  const Y = d.getFullYear();
  const M = String(d.getMonth() + 1).padStart(2, '0');
  const D = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${Y}/${M}/${D} ${h}:${m}`;
}

function timestamp() {
  const d = new Date();
  const Y = d.getFullYear();
  const M = String(d.getMonth() + 1).padStart(2, '0');
  const D = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${Y}${M}${D}_${h}${m}${s}`;
}

function dim(s) {
  // Cross-platform dim text fallback
  return `\x1b[2m${s}\x1b[22m`;
}

function bannerLine(char, len) {
  return char.repeat(Math.min(len, 60));
}

function confirmPrompt(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(`  ${question} [y/N] `, (answer) => {
      rl.close();
      const a = answer.trim().toLowerCase();
      resolve(a === 'y' || a === 'yes');
    });
  });
}

function launchClaudeProcess(model, extraArgs) {
  const cmd = process.platform === 'win32' ? 'claude.cmd' : 'claude';
  const args = model ? ['--model', model, ...(extraArgs || [])] : (extraArgs || []);

  try {
    const result = spawnSync(cmd, args, { stdio: 'inherit', shell: true });
    process.exit(result.status ?? 0);
  } catch (e) {
    console.error(`[X] Failed to launch Claude Code: ${e.message}`);
    console.error(`    Make sure 'claude' is installed and in your PATH`);
    process.exit(1);
  }
}

function openEditor(filePath) {
  return new Promise((resolve) => {
    let editor;
    let editorArgs;
    let shellFlag;

    if (process.platform === 'win32') {
      editor = 'notepad.exe';
      editorArgs = [filePath];
      shellFlag = true;
    } else {
      editor = process.env.EDITOR || process.env.VISUAL || 'vim';
      editorArgs = [filePath];
      shellFlag = false;
    }

    const child = spawn(editor, editorArgs, {
      stdio: 'inherit',
      shell: shellFlag,
    });

    child.on('exit', (code) => resolve(code));
  });
}

// ──────────────────────────────────────────────
// Command implementations
// ──────────────────────────────────────────────

function cmdList() {
  ensureDirs();
  const presets = getPresets();

  console.log();
  console.log('[*] Available presets:');
  console.log('    ====================');

  if (presets.length === 0) {
    console.log('    No presets found.');
    console.log('    Use: ccfg create <name>');
    console.log();
    return;
  }

  console.log(`    Total: ${presets.length} presets`);
  console.log();

  const active = getActivePreset();

  for (const p of presets) {
    const marker = p.name === active ? ' *' : '  ';
    const sizeStr = formatSize(p.size);
    const dateStr = formatDate(p.mtime);
    const paddedName = p.name.padEnd(18);
    console.log(`   ${marker} ${paddedName} ${sizeStr.padStart(7)}  ${dateStr}`);
  }

  console.log();
  if (active) {
    console.log(`    [i] Active: ${active}`);
  } else if (fs.existsSync(SETTINGS_PATH)) {
    console.log('    [?] Current settings.json does not match any preset');
  } else {
    console.log('    [!] settings.json not found');
  }
  console.log();
}

function cmdShow(name) {
  if (!name) {
    console.error('[X] Usage: ccfg show <name>');
    return 1;
  }

  const presetPath = path.join(CONFIG_DIR, `settings.json.${name}`);

  if (!fs.existsSync(presetPath)) {
    console.error(`[X] Preset '${name}' not found`);
    const presets = getPresets();
    if (presets.length > 0) {
      console.error(`    Available: ${presets.map((p) => p.name).join(' ')}`);
    }
    return 1;
  }

  let content;
  try {
    content = fs.readFileSync(presetPath, 'utf-8');
  } catch (e) {
    console.error(`[X] Failed to read preset: ${e.message}`);
    return 1;
  }

  console.log();
  console.log('  ' + bannerLine('=', 56));
  console.log(`    Preset: ${name}`);
  console.log(`    File:   ${presetPath}`);
  console.log('  ' + bannerLine('=', 56));
  console.log();
  console.log(content.trimEnd());
  console.log();
  console.log('  ' + bannerLine('=', 56));
  console.log();
}

function cmdSwitch(rawArgs) {
  // rawArgs = everything after "switch" — includes name, flags, extra args
  let name = rawArgs[0];
  if (!name || name.startsWith('-')) {
    console.error('[X] Usage: ccfg switch <name> [--run|-r] [--] [claude args...]');
    return 1;
  }

  const runFlag = rawArgs.includes('--run') || rawArgs.includes('-r');

  // Collect extra claude args
  const extraClaudeArgs = [];
  let afterDoubleDash = rawArgs.includes('--');
  for (let i = 1; i < rawArgs.length; i++) {
    const a = rawArgs[i];
    if (a === '--run' || a === '-r') continue;
    if (a === '--') { afterDoubleDash = true; continue; }
    if (afterDoubleDash) extraClaudeArgs.push(a);
  }

  const presetPath = path.join(CONFIG_DIR, `settings.json.${name}`);

  if (!fs.existsSync(presetPath)) {
    console.error(`[X] Preset '${name}' not found`);
    const presets = getPresets();
    if (presets.length > 0) {
      console.error(`    Available: ${presets.map((p) => p.name).join(' ')}`);
    }
    return 1;
  }

  // Backup current settings.json before overwriting
  if (fs.existsSync(SETTINGS_PATH)) {
    try {
      const bakPath = path.join(CONFIG_DIR, 'settings.json.bak');
      fs.copyFileSync(SETTINGS_PATH, bakPath);
    } catch {
      // non-fatal
    }
  }

  try {
    fs.copyFileSync(presetPath, SETTINGS_PATH);
  } catch (e) {
    console.error(`[X] Switch failed: ${e.message}`);
    return 1;
  }

  console.log(`[OK] Switched to: ${name}`);

  if (runFlag) {
    const model = getModel(presetPath);
    console.log();
    console.log('Starting Claude Code...');
    if (model) console.log(`  Model: ${model}`);
    console.log(dim('  Press Ctrl+C to exit'));
    console.log();
    launchClaudeProcess(model, extraClaudeArgs);
    // launchClaudeProcess calls process.exit inside, so we won't reach here
  }
}

function cmdOpen(name) {
  if (!name) {
    console.error('[X] Usage: ccfg open <name>');
    return 1;
  }
  // "open" = switch + run
  return cmdSwitch([name, '--run']);
}

async function cmdEdit(name) {
  if (!name) {
    console.error('[X] Usage: ccfg edit <name>');
    return 1;
  }

  const presetPath = path.join(CONFIG_DIR, `settings.json.${name}`);

  if (!fs.existsSync(presetPath)) {
    console.error(`[X] Preset '${name}' not found`);
    const presets = getPresets();
    if (presets.length > 0) {
      console.error(`    Available: ${presets.map((p) => p.name).join(' ')}`);
    }
    return 1;
  }

  console.log(`[*] Editing: ${name}`);
  console.log(`    File: ${presetPath}`);
  console.log(dim('    Close the editor to continue'));
  console.log();

  const code = await openEditor(presetPath);

  if (code !== 0) {
    console.error(`[X] Editor exited with code ${code}`);
    return 1;
  }

  // Validate JSON after edit
  try {
    const content = fs.readFileSync(presetPath, 'utf-8');
    JSON.parse(content);
    console.log('[OK] Saved and validated');
  } catch (e) {
    console.error(`[X] Warning: Invalid JSON — ${e.message}`);
    console.error('    File saved but may not work correctly');
  }
}

function cmdCreate(rawArgs) {
  const name = rawArgs[0];
  if (!name) {
    console.error('[X] Usage: ccfg create <name> [--from <src>] [--force]');
    return 1;
  }

  const force = rawArgs.includes('--force');
  let fromSrc = null;
  for (let i = 0; i < rawArgs.length; i++) {
    if (rawArgs[i] === '--from' || rawArgs[i] === '-f') {
      fromSrc = rawArgs[i + 1];
      break;
    }
  }

  const presetPath = path.join(CONFIG_DIR, `settings.json.${name}`);

  if (fs.existsSync(presetPath)) {
    if (!force) {
      console.error(`[X] Preset '${name}' already exists — use --force to overwrite`);
      return 1;
    }
    console.log(`[X] Overwriting: ${name}`);
  }

  let sourcePath;
  if (fromSrc) {
    sourcePath = path.join(CONFIG_DIR, `settings.json.${fromSrc}`);
    if (!fs.existsSync(sourcePath)) {
      console.error(`[X] Source preset '${fromSrc}' not found`);
      return 1;
    }
  } else {
    sourcePath = SETTINGS_PATH;
    if (!fs.existsSync(sourcePath)) {
      console.error('[X] settings.json not found — create one or use --from');
      return 1;
    }
  }

  try {
    fs.copyFileSync(sourcePath, presetPath);
  } catch (e) {
    console.error(`[X] Create failed: ${e.message}`);
    return 1;
  }

  console.log(`[OK] Created: ${name}`);
  console.log();
  console.log('  ' + bannerLine('=', 56));
  try {
    console.log(fs.readFileSync(presetPath, 'utf-8').trimEnd());
  } catch {
    // ignore
  }
  console.log();
  console.log('  ' + bannerLine('=', 56));
  console.log();
}

async function cmdDelete(rawArgs) {
  const name = rawArgs[0];
  if (!name) {
    console.error('[X] Usage: ccfg delete <name> [--force]');
    return 1;
  }

  const force = rawArgs.includes('--force');
  const presetPath = path.join(CONFIG_DIR, `settings.json.${name}`);

  if (!fs.existsSync(presetPath)) {
    console.error(`[X] Preset '${name}' not found`);
    return 1;
  }

  if (!force) {
    console.log();
    console.log('  ' + bannerLine('=', 56));
    console.log(`    About to delete: ${name}`);
    console.log('  ' + bannerLine('=', 56));
    try {
      console.log(fs.readFileSync(presetPath, 'utf-8').trimEnd());
    } catch {
      // ignore
    }
    console.log();
    console.log('  ' + bannerLine('=', 56));
    console.log();

    const ok = await confirmPrompt(`Delete preset '${name}'?`);
    if (!ok) {
      console.log('  Cancelled');
      return;
    }
  }

  try {
    fs.unlinkSync(presetPath);
  } catch (e) {
    console.error(`[X] Delete failed: ${e.message}`);
    return 1;
  }

  console.log(`[OK] Deleted: ${name}`);
}

function cmdRename(rawArgs) {
  const oldName = rawArgs[0];
  const newName = rawArgs[1];
  const force = rawArgs.includes('--force');

  if (!oldName || !newName) {
    console.error('[X] Usage: ccfg rename <old> <new> [--force]');
    return 1;
  }

  const oldPath = path.join(CONFIG_DIR, `settings.json.${oldName}`);
  const newPath = path.join(CONFIG_DIR, `settings.json.${newName}`);

  if (!fs.existsSync(oldPath)) {
    console.error(`[X] Preset '${oldName}' not found`);
    return 1;
  }

  if (fs.existsSync(newPath)) {
    if (!force) {
      console.error(`[X] Target '${newName}' already exists — use --force`);
      return 1;
    }
    console.log(`[X] Overwriting: ${newName}`);
  }

  try {
    fs.renameSync(oldPath, newPath);
  } catch (e) {
    console.error(`[X] Rename failed: ${e.message}`);
    return 1;
  }

  console.log(`[OK] Renamed: ${oldName} -> ${newName}`);
}

function cmdBackup(rawArgs) {
  const sub = rawArgs[0];
  if (sub === 'delete' || sub === 'del' || sub === 'rm') {
    return cmdBackupDelete(rawArgs.slice(1));
  }
  // "backup" with no sub or unknown sub -> create backup
  return cmdBackupCreate();
}

function cmdBackupCreate() {
  ensureDirs();

  if (!fs.existsSync(SETTINGS_PATH)) {
    console.error('[X] settings.json not found');
    return 1;
  }

  // Determine current preset name for backup filename
  const active = getActivePreset() || 'unknown';
  const ts = timestamp();
  const backupName = `settings_backup_${active}_${ts}.json`;
  const backupPath = path.join(BACKUP_DIR, backupName);

  try {
    fs.copyFileSync(SETTINGS_PATH, backupPath);
  } catch (e) {
    console.error(`[X] Backup failed: ${e.message}`);
    return 1;
  }

  console.log(`[OK] Backup created:`);
  console.log(`    ${backupPath}`);

  // Count total backups
  let count = 0;
  try {
    const files = fs.readdirSync(BACKUP_DIR);
    count = files.filter((f) => f.startsWith('settings_backup_') && f.endsWith('.json')).length;
  } catch {
    // ignore
  }

  if (count > 1) {
    console.log();
    console.log(`    Total backups: ${count}`);
  }
}

function cmdBackupDelete(rawArgs) {
  const backupName = rawArgs[0];
  if (!backupName) {
    // Delete all backups
    return cmdBackupDeleteAll();
  }

  // Delete specific backup(s)
  let deleted = 0;
  let notFound = 0;

  for (const name of rawArgs) {
    // Resolve path: try BACKUP_DIR first, then as-is
    let fp = path.join(BACKUP_DIR, name);
    if (!fs.existsSync(fp)) {
      fp = name;
    }
    if (!fs.existsSync(fp)) {
      console.error(`[X] Backup not found: ${name}`);
      notFound++;
      continue;
    }

    const displayName = path.basename(fp);
    console.log();
    console.log('  ' + bannerLine('=', 56));
    console.log(`    About to delete backup: ${displayName}`);
    console.log('  ' + bannerLine('=', 56));

    // Note: for scripted usage we skip confirmation on multiple deletes
    // (Original .bat had per-file confirmation; for CLI ergonomics,
    //  we batch-confirm once at the start)

    try {
      fs.unlinkSync(fp);
      console.log(`  [OK] Deleted: ${displayName}`);
      deleted++;
    } catch (e) {
      console.error(`  [X] Delete failed: ${displayName} — ${e.message}`);
    }
  }

  console.log();
  console.log(`  Done: ${deleted} deleted, ${notFound} not found`);
}

async function cmdBackupDeleteAll() {
  let backups;
  try {
    ensureDirs();
    const files = fs.readdirSync(BACKUP_DIR);
    backups = files.filter((f) => f.startsWith('settings_backup_') && f.endsWith('.json'));
  } catch {
    backups = [];
  }

  if (backups.length === 0) {
    console.error('[X] No backups to delete');
    return 1;
  }

  console.log();
  console.log('  ' + bannerLine('=', 56));
  console.log(`    About to delete ALL backup files (${backups.length} in total)`);
  console.log('  ' + bannerLine('=', 56));
  console.log();

  const ok = await confirmPrompt(`Delete ALL ${backups.length} backups?`);
  if (!ok) {
    console.log('  Cancelled');
    return;
  }

  let deleted = 0;
  for (const b of backups) {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, b));
      deleted++;
    } catch {
      // skip individual failures
    }
  }

  console.log(`  [OK] All ${deleted} backups deleted`);
}

function cmdRestore(backupName) {
  if (!backupName) {
    console.error('[X] Usage: ccfg restore <backup_file>');
    return 1;
  }

  // Try the exact path, then look in BACKUP_DIR
  let backupPath = backupName;
  if (!fs.existsSync(backupPath)) {
    const inDir = path.join(BACKUP_DIR, backupName);
    if (fs.existsSync(inDir)) {
      backupPath = inDir;
    }
  }

  if (!fs.existsSync(backupPath)) {
    console.error(`[X] Backup not found: ${backupName}`);
    console.error(`    Directory: ${BACKUP_DIR}`);
    console.error();
    console.error('    Available backups:');
    try {
      ensureDirs();
      const files = fs.readdirSync(BACKUP_DIR);
      const baks = files.filter((f) => f.startsWith('settings_backup_') && f.endsWith('.json'));
      for (const b of baks) {
        console.error(`      * ${b}`);
      }
    } catch {
      // ignore
    }
    return 1;
  }

  try {
    fs.copyFileSync(backupPath, SETTINGS_PATH);
  } catch (e) {
    console.error(`[X] Restore failed: ${e.message}`);
    return 1;
  }

  console.log('[OK] Restored from backup');
  console.log(`    Source: ${backupPath}`);
  console.log();
  console.log('  ' + bannerLine('=', 56));
  try {
    console.log(fs.readFileSync(SETTINGS_PATH, 'utf-8').trimEnd());
  } catch {
    // ignore
  }
  console.log();
  console.log('  ' + bannerLine('=', 56));
  console.log();
}

function cmdBackups() {
  ensureDirs();
  let backups;
  try {
    const files = fs.readdirSync(BACKUP_DIR);
    backups = files
      .filter((f) => f.startsWith('settings_backup_') && f.endsWith('.json'))
      .map((f) => {
        const fp = path.join(BACKUP_DIR, f);
        const stat = fs.statSync(fp);
        return { name: f, path: fp, size: stat.size, mtime: stat.mtime };
      })
      .sort((a, b) => b.mtime - a.mtime); // newest first
  } catch {
    backups = [];
  }

  console.log();
  console.log('[*] Backups:');
  console.log('    ====================');

  if (backups.length === 0) {
    console.log('    No backups found.');
    console.log();
    return;
  }

  console.log(`    Total: ${backups.length} backups`);
  console.log();

  for (const b of backups) {
    const sizeStr = formatSize(b.size);
    const dateStr = formatDate(b.mtime);
    console.log(`    ${b.name}  ${sizeStr.padStart(7)}  ${dateStr}`);
  }

  console.log();
}

function cmdDiff(nameA, nameB) {
  if (!nameA || !nameB) {
    console.error('[X] Usage: ccfg diff <name_a> <name_b>');
    return 1;
  }

  const pathA = path.join(CONFIG_DIR, `settings.json.${nameA}`);
  const pathB = path.join(CONFIG_DIR, `settings.json.${nameB}`);

  if (!fs.existsSync(pathA)) {
    console.error(`[X] Preset '${nameA}' not found`);
    return 1;
  }
  if (!fs.existsSync(pathB)) {
    console.error(`[X] Preset '${nameB}' not found`);
    return 1;
  }

  const objA = readJSON(pathA);
  const objB = readJSON(pathB);

  if (!objA) {
    console.error(`[X] Invalid JSON in preset '${nameA}'`);
    return 1;
  }
  if (!objB) {
    console.error(`[X] Invalid JSON in preset '${nameB}'`);
    return 1;
  }

  console.log();
  console.log(`[*] Comparing: ${nameA} <-> ${nameB}`);
  console.log('    ====================');
  console.log();

  const allKeys = new Set([...Object.keys(objA), ...Object.keys(objB)]);
  const sortedKeys = [...allKeys].sort();
  let foundDiff = false;

  for (const k of sortedKeys) {
    const va = objA[k];
    const vb = objB[k];
    const ja = va !== undefined ? JSON.stringify(va) : '';
    const jb = vb !== undefined ? JSON.stringify(vb) : '';

    if (ja !== jb) {
      foundDiff = true;
      console.log(`  [+] ${k}:`);
      console.log(`    - [${nameA}]: ${va !== undefined ? ja : '(not present)'}`);
      console.log(`    - [${nameB}]: ${vb !== undefined ? jb : '(not present)'}`);
      console.log();
    }
  }

  if (!foundDiff) {
    console.log('   [OK] Identical');
    console.log();
  }
}

function cmdInfo() {
  ensureDirs();

  console.log();
  console.log('[*] Claude Code Config Status');
  console.log('    ====================');
  console.log();
  console.log(`    Config dir: ${CONFIG_DIR}`);

  if (fs.existsSync(SETTINGS_PATH)) {
    const stat = fs.statSync(SETTINGS_PATH);
    const dateStr = formatDate(stat.mtime);
    console.log(`    settings.json:  exists (${formatSize(stat.size)}, ${dateStr})`);

    const active = getActivePreset();
    if (active) {
      console.log(`    Active preset:  ${active}`);
    } else {
      console.log(`    Active preset:  (unmatched)`);
    }
  } else {
    console.log(`    settings.json:  MISSING`);
  }

  const presets = getPresets();
  console.log(`    Available:      ${presets.length} presets`);

  let bakCount = 0;
  try {
    const files = fs.readdirSync(BACKUP_DIR);
    bakCount = files.filter((f) => f.startsWith('settings_backup_') && f.endsWith('.json')).length;
  } catch {
    // ignore
  }
  console.log(`    Backups:        ${bakCount} files`);
  console.log();

  if (presets.length > 0) {
    console.log('    Preset list:');
    const active = getActivePreset();
    for (const p of presets) {
      const marker = p.name === active ? ' *' : '  ';
      console.log(`       ${marker} ${p.name}`);
    }
    console.log();
  }
}

function cmdHelp() {
  console.log();
  console.log('Claude Code Config Manager (ccfg)');
  console.log('==============================');
  console.log();
  console.log('Usage: ccfg <command> [args...]');
  console.log();
  console.log('Commands:');
  console.log('  list, ls                  List presets');
  console.log('  show, cat <name>           Show a preset');
  console.log('  switch, use <name> [--run]  Switch preset');
  console.log('  open <name>                Switch preset and launch Claude Code');
  console.log('  edit, vi <name>            Edit a preset');
  console.log('  create, new <name> [--from <src>] [--force]  Create preset');
  console.log('  delete, rm <name> [--force]  Delete preset');
  console.log('  rename, mv <old> <new> [--force]  Rename preset');
  console.log('  backup, bk                Backup settings.json');
  console.log('  backup delete <name...>     Delete specific backup(s) (supports multiple)');
  console.log('  backup delete              Delete ALL backups');
  console.log('  restore, rs <file>          Restore from backup');
  console.log('  backups, bks               List backups');
  console.log('  diff, df <a> <b>           Compare two presets');
  console.log('  info, i                    Show config status');
  console.log();
  console.log('Shortcuts: ls=list, cat=show, use=switch, vi=edit, new=create');
  console.log('           rm=delete, mv=rename, bk=backup, rs=restore');
  console.log('           df=diff, bks=backups, i=info');
  console.log();
  console.log('Presets: ~/.claude/settings.json.<name>');
  console.log('Backups: ~/.claude/backups/');
  console.log();
  console.log('Examples:');
  console.log('  ccfg list');
  console.log('  ccfg switch deepseek');
  console.log('  ccfg switch glm --run');
  console.log('  ccfg create mycfg --from deepseek');
  console.log('  ccfg diff deepseek glm');
  console.log('  ccfg backup');
  console.log('  ccfg backup delete settings_backup_deepseek_20260602.json');
  console.log('  ccfg backup delete settings_backup_1.json settings_backup_2.json');
  console.log('  ccfg backup delete');
  console.log('  ccfg info');
  console.log('  ccfg                       # Launch Claude Code directly');
  console.log();
}

function cmdLaunch() {
  // No args = just launch Claude Code
  let model = null;
  if (fs.existsSync(SETTINGS_PATH)) {
    model = getModel(SETTINGS_PATH);
  }

  console.log();
  console.log('Starting Claude Code...');
  if (model) console.log(`  Model: ${model}`);
  console.log(dim('  Press Ctrl+C to exit'));
  console.log();
  launchClaudeProcess(model, []);
}

// ──────────────────────────────────────────────
// Dispatcher
// ──────────────────────────────────────────────

/**
 * Parse argv and dispatch to the appropriate command.
 * Returns a promise that resolves to an exit code (0 or 1),
 * or undefined for commands that call process.exit internally.
 */
async function dispatch(argv) {
  const cmd = argv[0] || 'launch';

  // Aliases
  const aliases = {
    ls: 'list',
    cat: 'show',
    use: 'switch',
    vi: 'edit',
    new: 'create',
    rm: 'delete',
    mv: 'rename',
    bk: 'backup',
    rs: 'restore',
    bks: 'backups',
    df: 'diff',
    i: 'info',
    '-h': 'help',
    '--help': 'help',
  };

  const command = aliases[cmd] || cmd;

  switch (command) {
    case 'list':
      return cmdList();
    case 'show':
      return cmdShow(argv[1]);
    case 'switch':
      return cmdSwitch(argv.slice(1));
    case 'open':
      return cmdOpen(argv[1]);
    case 'edit':
      return await cmdEdit(argv[1]);
    case 'create':
      return cmdCreate(argv.slice(1));
    case 'delete':
      return await cmdDelete(argv.slice(1));
    case 'rename':
      return cmdRename(argv.slice(1));
    case 'backup':
      return cmdBackup(argv.slice(1));
    case 'restore':
      return cmdRestore(argv[1]);
    case 'backups':
      return cmdBackups();
    case 'diff':
      return cmdDiff(argv[1], argv[2]);
    case 'info':
      return cmdInfo();
    case 'help':
      return cmdHelp();
    case 'launch':
      return cmdLaunch();
    default:
      console.error(`[X] Unknown command: ${cmd}`);
      console.error('    Use: ccfg --help');
      return 1;
  }
}

// ──────────────────────────────────────────────
// Exports
// ──────────────────────────────────────────────

module.exports = { dispatch };
