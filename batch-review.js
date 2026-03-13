import crossSpawn from 'cross-spawn';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildReviewPrompt } from './src/prompt.js';
import { notify } from './src/notify.js';
import { log } from './src/log.js';
import { capturesDir, claudeModel, maxTurns } from './src/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mcpConfig = path.join(__dirname, 'src', 'mcp-config.json');
const CAPTURES = capturesDir;
const VALID_ACTIONS = ['keep', 'vendor', 'trade', 'unsure', 'other'];

// Gather all D2R images
const files = fs.readdirSync(CAPTURES).filter(
  f => f.startsWith('Diablo II') && (f.endsWith('.png') || f.endsWith('.jpg'))
);

// Rename .png → .jpg if already compressed
for (const file of files) {
  if (file.endsWith('.png')) {
    const src = path.join(CAPTURES, file);
    fs.renameSync(src, src.replace(/\.png$/, '.jpg'));
  }
}

const jpgFiles = fs.readdirSync(CAPTURES).filter(
  f => f.startsWith('Diablo II') && f.endsWith('.jpg')
);

log.banner(CAPTURES, claudeModel, maxTurns);
log.info(`Found ${jpgFiles.length} screenshots to process`);
log.sep();

let counts = { keep: 0, trade: 0, vendor: 0, unsure: 0, other: 0 };

for (let i = 0; i < jpgFiles.length; i++) {
  const filename = jpgFiles[i];
  log.header(`[${i + 1}/${jpgFiles.length}] ${filename}`);

  const prompt = buildReviewPrompt(filename);
  const startTime = Date.now();
  const result = await runClaude(prompt);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  const items = parseResponse(result);
  const topAction = items.length > 0 ? items[0].action : 'other';

  for (const item of items) {
    log.decision(item.action, item.title, item.description);
    await notify(item.title, item.description, item.action);
  }

  moveFile(filename, topAction);
  counts[topAction] = (counts[topAction] || 0) + 1;
  log.result(`Moved → ${topAction}/ (${elapsed}s)`);
  log.sep();
}

// Summary
log.header('Batch complete');
log.step(`✅ Keep: ${counts.keep}  💰 Trade: ${counts.trade}  🗑️  Vendor: ${counts.vendor}  ❓ Unsure: ${counts.unsure}  📋 Other: ${counts.other}`);
log.result(`Total: ${jpgFiles.length} screenshots processed`);

// --- Helpers ---

function runClaude(prompt) {
  return new Promise((resolve) => {
    const args = [
      '-p', prompt,
      '--mcp-config', mcpConfig,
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
        resolve(`ERROR: claude exited ${code}: ${stderr.slice(0, 300)}`);
      } else {
        resolve(stdout.trim());
      }
    });

    child.on('error', (err) => {
      resolve(`ERROR: ${err.message}`);
    });
  });
}

function parseResponse(text) {
  const json = tryParseJson(text);
  if (json) return json;

  const legacy = parseLegacyFormat(text);
  if (legacy.length > 0) return legacy;

  log.step('Raw output (parse failed):');
  for (const line of text.split('\n').slice(0, 10)) {
    log.step(`  ${line.trim()}`);
  }
  const action = proseFallback(text);
  return [{ title: '(unparsed)', description: text.split('\n')[0]?.trim() || '', action }];
}

function tryParseJson(text) {
  let cleaned = text.replace(/```json?\s*/g, '').replace(/```\s*/g, '').trim();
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
  if (/\b(vendor|charsi|akara|sell it|sell to npc|worthless|trash|charsi food)\b/.test(lower)) return 'vendor';
  if (/\b(keep|self[- ]use|equip|larzuk)\b/.test(lower)) return 'keep';
  if (/\b(traderie|sell to player|worth \w+ rune|list on|trade value)\b/.test(lower) && !/\bno (trade|value)\b/.test(lower)) return 'trade';
  return 'other';
}

function moveFile(filename, decision) {
  const folder = VALID_ACTIONS.includes(decision) ? decision : 'other';
  const destDir = path.join(CAPTURES, folder);
  fs.mkdirSync(destDir, { recursive: true });
  try {
    fs.renameSync(path.join(CAPTURES, filename), path.join(destDir, filename));
  } catch (err) {
    log.error(`Failed to move: ${err.message}`);
  }
}
