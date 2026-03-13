import chokidar from 'chokidar';
import crossSpawn from 'cross-spawn';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { capturesDir, claudeModel, maxTurns } from './config.js';
import { notify } from './notify.js';
import { compressScreenshot } from './compress.js';
import { buildReviewPrompt } from './prompt.js';
import { log } from './log.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const VALID_ACTIONS = ['keep', 'vendor', 'trade', 'unsure', 'other'];

// --- Queue: process one screenshot at a time ---
const queue = [];
let processing = false;

function enqueue(filePath) {
  queue.push(filePath);
  log.info(`📥 Queued: ${path.basename(filePath)} ${queue.length > 1 ? `(${queue.length} in queue)` : ''}`);
  processNext();
}

async function processNext() {
  if (processing || queue.length === 0) return;
  processing = true;

  const pngPath = queue.shift();
  const name = path.basename(pngPath);

  log.header(`Reviewing ${name}`);

  try {
    // Compress
    log.step('Compressing PNG → JPEG...');
    const jpgPath = await compressScreenshot(pngPath);
    const sizeMB = (fs.statSync(jpgPath).size / 1024 / 1024).toFixed(1);
    log.step(`Compressed → ${path.basename(jpgPath)} (${sizeMB} MB)`);
    const filename = path.basename(jpgPath);

    // Review
    log.step('Sending to Claude for review...');
    const startTime = Date.now();
    const result = await reviewScreenshot(filename);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    log.step(`Review complete (${elapsed}s)`);

    // Parse
    const items = parseResponse(result);
    const topAction = items.length > 0 ? items[0].action : 'other';

    for (const item of items) {
      if (item.traderie_checked) {
        log.step('Traderie price check: yes');
      }
      log.decision(item.action, item.title, item.description);
      if (item.tip) {
        log.step(`Tip: ${item.tip}`);
      }
      await notify(item.title, item.description, item.action);
    }

    // Move file
    moveScreenshot(jpgPath, topAction);
    log.result(`Moved → ${topAction}/`);
    log.sep();
  } catch (err) {
    log.error(`Failed: ${name} — ${err.message}`);
    await notify(name, `Review failed: ${err.message}`, 'other');
    moveScreenshot(pngPath.replace(/\.png$/i, '.jpg'), 'other');
    log.sep();
  }

  processing = false;
  processNext();
}

// --- Claude CLI review ---

function reviewScreenshot(filename) {
  return new Promise((resolve, reject) => {
    const prompt = buildReviewPrompt(filename);

    const args = [
      '-p', prompt,
      '--mcp-config', path.join(__dirname, 'mcp-config.json'),
      '--dangerously-skip-permissions',
      '--no-session-persistence',
      '--allowedTools', 'mcp__d2r__get_screenshot,mcp__d2r__update_item,mcp__d2r__get_item_database,mcp__traderie__search_listings,mcp__traderie__get_item_price_history',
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

// --- Parse Claude's JSON response ---

function parseResponse(text) {
  // Try JSON parse first (primary path)
  const json = tryParseJson(text);
  if (json) return json;

  // Fallback: try old ITEM: format
  const legacy = parseLegacyFormat(text);
  if (legacy.length > 0) return legacy;

  // Last resort: prose fallback
  log.step('Raw output (parse failed):');
  for (const line of text.split('\n').slice(0, 10)) {
    log.step(`  ${line.trim()}`);
  }
  const action = proseFallback(text);
  return [{ title: '(unparsed)', description: text.split('\n')[0]?.trim() || '', action }];
}

function tryParseJson(text) {
  // Strip markdown code fences if present
  let cleaned = text.replace(/```json?\s*/g, '').replace(/```\s*/g, '').trim();

  // Find the JSON array in the text
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1) return null;

  try {
    const arr = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(arr) || arr.length === 0) return null;

    return arr.map(item => ({
      title: String(item.title || '').trim(),
      description: String(item.description || '').trim(),
      action: VALID_ACTIONS.includes(item.action) ? item.action : 'other',
      traderie_checked: Boolean(item.traderie_checked),
      tip: String(item.tip || '').trim(),
    }));
  } catch {
    return null;
  }
}

function parseLegacyFormat(text) {
  const items = [];
  for (const line of text.split('\n')) {
    const clean = line.replace(/\*{1,2}/g, '');
    const match = clean.match(/ITEM:\s*(.+?)\s*\|\s*QUALITY:\s*(.+?)\s*\|\s*DECISION:\s*(\w+)\s*\|\s*REASON:\s*(.+)/i);
    if (match) {
      const action = match[3].trim().toLowerCase();
      items.push({
        title: match[1].trim(),
        description: match[4].trim(),
        action: VALID_ACTIONS.includes(action) ? action : 'other',
      });
    }
  }
  return items;
}

function proseFallback(text) {
  const lower = text.replace(/\*{1,2}/g, '').toLowerCase();
  if (lower.includes('no_items') || lower.includes('no items')) return 'other';
  // Vendor first — avoids "no trade value" false positive
  if (/\b(vendor|charsi|akara|sell it|sell to npc|worthless|trash|charsi food)\b/.test(lower)) return 'vendor';
  if (/\b(keep|self[- ]use|equip|larzuk)\b/.test(lower)) return 'keep';
  if (/\b(traderie|sell to player|worth \w+ rune|list on|trade value)\b/.test(lower) && !/\bno (trade|value)\b/.test(lower)) return 'trade';
  return 'other';
}

// --- Move screenshot to subfolder ---

function moveScreenshot(filePath, decision) {
  const folder = VALID_ACTIONS.includes(decision) ? decision : 'other';
  const destDir = path.join(capturesDir, folder);
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, path.basename(filePath));
  try {
    fs.renameSync(filePath, dest);
  } catch (err) {
    log.error(`Failed to move file: ${err.message}`);
  }
}

// --- Start watching ---

log.banner(capturesDir, claudeModel, maxTurns);

const watcher = chokidar.watch(capturesDir, {
  ignoreInitial: true,
  depth: 0,
  awaitWriteFinish: {
    stabilityThreshold: 1500,
    pollInterval: 200,
  },
});

watcher.on('add', (filePath) => {
  if (filePath.endsWith('.png')) {
    enqueue(filePath);
  }
});

watcher.on('error', (err) => {
  log.error(`Chokidar error: ${err.message}`);
});

process.on('SIGINT', () => {
  log.info('\n👋 Shutting down...');
  watcher.close().then(() => process.exit(0));
});
