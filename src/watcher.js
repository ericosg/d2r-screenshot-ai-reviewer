import chokidar from 'chokidar';
import crossSpawn from 'cross-spawn';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { capturesDir, claudeModel, maxTurns } from './config.js';
import { notify } from './notify.js';
import { compressScreenshot } from './compress.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_PATH = path.join(__dirname, '..', 'watcher.log');

// --- Logging: mirror console to watcher.log (append, timestamped) ---

function writeLog(level, args) {
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const line = `[${ts}] ${args.map(String).join(' ')}\n`;
  fs.appendFileSync(LOG_PATH, line);
}

const _log = console.log.bind(console);
const _err = console.error.bind(console);
console.log = (...args) => { _log(...args); writeLog('INFO', args); };
console.error = (...args) => { _err(...args); writeLog('ERROR', args); };

// --- Queue: process one screenshot at a time ---
const queue = [];
let processing = false;

function enqueue(filePath) {
  console.log(`[watcher] Queued: ${path.basename(filePath)}`);
  queue.push(filePath);
  processNext();
}

async function processNext() {
  if (processing || queue.length === 0) return;
  processing = true;

  const pngPath = queue.shift();
  console.log(`[watcher] Processing: ${path.basename(pngPath)} (${queue.length} remaining in queue)`);

  try {
    const jpgPath = await compressScreenshot(pngPath);
    const filename = path.basename(jpgPath);
    const result = await reviewScreenshot(filename);
    console.log(`[watcher] Review result:\n${result}`);

    const decision = parseTopDecision(result);
    await notify(`D2R: ${filename}`, result, decision);
    moveScreenshot(jpgPath, decision);
  } catch (err) {
    const label = path.basename(pngPath);
    console.error(`[watcher] Error reviewing ${label}: ${err.message}`);
    await notify(`D2R Error: ${label}`, `Review failed: ${err.message}`, 'pending');
    moveScreenshot(pngPath.replace(/\.png$/i, '.jpg'), 'other');
  }

  processing = false;
  processNext();
}

// --- Claude CLI review ---

function reviewScreenshot(filename) {
  return new Promise((resolve, reject) => {
    const prompt = [
      `Review the D2R screenshot '${filename}'. Use get_screenshot to view it.`,
      'For each item visible:',
      '1. Identify name, quality, all affixes',
      '2. Evaluate for Necromancer and Barbarian',
      '3. Check if it\'s a Larzuk socket candidate',
      '4. Decide: keep / vendor / trade / unsure',
      'Use update_item to record each item.',
      '',
      'Output rules:',
      '- For each item: ITEM: [name] | QUALITY: [q] | DECISION: [d] | REASON: [one line]',
      '- If no item tooltip is visible (gameplay, menus, loading screens): output exactly NO_ITEMS',
      '- Use "unsure" when you cannot confidently decide between keep and vendor',
    ].join('\n');

    const args = [
      '-p', prompt,
      '--mcp-config', path.join(__dirname, 'mcp-config.json'),
      '--dangerously-skip-permissions',
      '--no-session-persistence',
      '--allowedTools', 'mcp__d2r__get_screenshot,mcp__d2r__update_item,mcp__d2r__get_item_database',
      '--model', claudeModel,
      '--output-format', 'text',
      '--max-turns', String(maxTurns),
    ];

    const child = crossSpawn('claude', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CLAUDECODE: '', GIT_PAGER: 'cat', PAGER: 'cat' },
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`claude exited with code ${code}: ${stderr.slice(0, 500)}`));
      } else {
        resolve(stdout.trim());
      }
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to spawn claude: ${err.message}`));
    });
  });
}

// --- Parse the top decision from Claude's summary output ---

function parseTopDecision(text) {
  const lower = text.toLowerCase();

  // Non-item screenshot
  if (lower.includes('no_items') || lower.includes('no items')) return 'other';

  // Priority: keep > trade > unsure > vendor
  if (lower.includes('decision: keep') || lower.includes('| keep |')) return 'keep';
  if (lower.includes('decision: trade') || lower.includes('| trade |')) return 'trade';
  if (lower.includes('decision: unsure') || lower.includes('| unsure |')) return 'unsure';
  if (lower.includes('decision: vendor') || lower.includes('| vendor |')) return 'vendor';
  return 'other';
}

// --- Move screenshot to subfolder after review ---

function moveScreenshot(filePath, decision) {
  const validFolders = ['keep', 'vendor', 'trade', 'unsure', 'other'];
  const folder = validFolders.includes(decision) ? decision : 'other';
  const destDir = path.join(capturesDir, folder);
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, path.basename(filePath));
  try {
    fs.renameSync(filePath, dest);
    console.log(`[watcher] Moved → ${folder}/${path.basename(filePath)}`);
  } catch (err) {
    console.error(`[watcher] Failed to move file: ${err.message}`);
  }
}

// --- Start watching ---

console.log(`[watcher] Watching: ${capturesDir}`);
console.log(`[watcher] Model: ${claudeModel} | Max turns: ${maxTurns}`);

const watcher = chokidar.watch(capturesDir, {
  ignoreInitial: true,
  depth: 0,
  awaitWriteFinish: {
    stabilityThreshold: 1500,
    pollInterval: 200,
  },
});

watcher.on('add', (filePath) => {
  const filename = path.basename(filePath);
  if (filename.startsWith('Diablo II') && filename.endsWith('.png')) {
    enqueue(filePath);
  }
});

watcher.on('error', (err) => {
  console.error(`[watcher] Chokidar error: ${err.message}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n[watcher] Shutting down...');
  watcher.close().then(() => process.exit(0));
});
