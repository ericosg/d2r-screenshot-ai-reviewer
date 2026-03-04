import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, '..', '.env');

// Minimal .env parser — no dependency needed
const env = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    env[key] = val;
  }
}

export const ntfyTopic = env.NTFY_TOPIC || '';
export const capturesDir = env.CAPTURES_DIR || 'C:/Users/eric/Videos/Captures';
export const claudeModel = env.CLAUDE_MODEL || 'sonnet';
export const maxTurns = parseInt(env.MAX_TURNS, 10) || 10;
