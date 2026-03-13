import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_PATH = path.join(__dirname, '..', 'watcher.log');

// ANSI color helpers
const c = {
  reset:   '\x1b[0m',
  bold:    '\x1b[1m',
  dim:     '\x1b[2m',
  red:     '\x1b[31m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  blue:    '\x1b[34m',
  magenta: '\x1b[35m',
  cyan:    '\x1b[36m',
  white:   '\x1b[37m',
  gray:    '\x1b[90m',
  bgGreen: '\x1b[42m',
  bgYellow:'\x1b[43m',
  bgRed:   '\x1b[41m',
  bgBlue:  '\x1b[44m',
  bgMagenta:'\x1b[45m',
};

// Decision colors and icons
const DECISION_STYLE = {
  keep:   { icon: '✅', color: c.green,   bg: c.bgGreen },
  trade:  { icon: '💰', color: c.yellow,  bg: c.bgYellow },
  vendor: { icon: '🗑️',  color: c.gray,    bg: '' },
  unsure: { icon: '❓', color: c.magenta, bg: c.bgMagenta },
  other:  { icon: '📋', color: c.blue,    bg: c.bgBlue },
};

function ts() {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

function writeFile(line) {
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  fs.appendFileSync(LOG_PATH, `[${stamp}] ${line}\n`);
}

// Strip ANSI codes for log file
function strip(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

export const log = {
  // General info
  info(msg) {
    const out = `${c.gray}${ts()}${c.reset} ${c.dim}│${c.reset} ${msg}`;
    process.stdout.write(out + '\n');
    writeFile(strip(msg));
  },

  // Error
  error(msg) {
    const out = `${c.gray}${ts()}${c.reset} ${c.red}│ ✗ ${msg}${c.reset}`;
    process.stderr.write(out + '\n');
    writeFile(`ERROR: ${strip(msg)}`);
  },

  // Section header
  header(msg) {
    const out = `\n${c.gray}${ts()}${c.reset} ${c.cyan}${c.bold}┌─ ${msg}${c.reset}`;
    process.stdout.write(out + '\n');
    writeFile(`--- ${strip(msg)} ---`);
  },

  // Sub-step
  step(msg) {
    const out = `${c.gray}${ts()}${c.reset} ${c.cyan}├─${c.reset} ${msg}`;
    process.stdout.write(out + '\n');
    writeFile(`  ${strip(msg)}`);
  },

  // Final result line
  result(msg) {
    const out = `${c.gray}${ts()}${c.reset} ${c.cyan}└─${c.reset} ${msg}`;
    process.stdout.write(out + '\n');
    writeFile(`  ${strip(msg)}`);
  },

  // Decision badge
  decision(decision, itemName, reason) {
    const s = DECISION_STYLE[decision] || DECISION_STYLE.other;
    const badge = `${s.color}${c.bold}${s.icon} ${decision.toUpperCase()}${c.reset}`;
    const out = `${c.gray}${ts()}${c.reset} ${c.cyan}├─${c.reset} ${badge} ${c.white}${c.bold}${itemName}${c.reset}`;
    process.stdout.write(out + '\n');
    if (reason) {
      process.stdout.write(`${c.gray}${ts()}${c.reset} ${c.cyan}│${c.reset}  ${c.dim}${reason}${c.reset}\n`);
    }
    writeFile(`  ${decision.toUpperCase()}: ${itemName} — ${reason || ''}`);
  },

  // Startup banner
  banner(capturesDir, model, maxTurns) {
    const lines = [
      '',
      `${c.cyan}${c.bold}  ╔══════════════════════════════════════╗${c.reset}`,
      `${c.cyan}${c.bold}  ║     D2R Screenshot Watcher Bot       ║${c.reset}`,
      `${c.cyan}${c.bold}  ╚══════════════════════════════════════╝${c.reset}`,
      '',
      `  ${c.dim}Watch:${c.reset}  ${capturesDir}`,
      `  ${c.dim}Model:${c.reset}  ${c.white}${model}${c.reset}`,
      `  ${c.dim}Turns:${c.reset}  ${maxTurns}`,
      `  ${c.dim}Log:${c.reset}    watcher.log`,
      '',
      `  ${c.green}Waiting for screenshots...${c.reset}`,
      `${c.dim}${'─'.repeat(46)}${c.reset}`,
    ];
    process.stdout.write(lines.join('\n') + '\n');
    writeFile(`Started — watching ${capturesDir}, model=${model}, turns=${maxTurns}`);
  },

  // Separator
  sep() {
    process.stdout.write(`${c.dim}${'─'.repeat(46)}${c.reset}\n`);
    writeFile('─'.repeat(46));
  },
};
