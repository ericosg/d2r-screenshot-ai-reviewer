import crossSpawn from 'cross-spawn';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mcpConfig = path.join(__dirname, 'src', 'mcp-config.json');
const filename = 'Diablo II_ Resurrected 03_03_2026 6_52_56 PM.jpg';

const prompt = `Use get_screenshot to view '${filename}'. Describe what you see in 1 sentence.`;

console.log('Testing claude -p with cross-spawn (no shell: true)...');
console.log(`Prompt: ${prompt}\n`);

const args = [
  '-p', prompt,
  '--mcp-config', mcpConfig,
  '--dangerously-skip-permissions',
  '--no-session-persistence',
  '--allowedTools', 'mcp__d2r__get_screenshot,mcp__d2r__update_item,mcp__d2r__get_item_database',
  '--model', 'sonnet',
  '--output-format', 'text',
  '--max-turns', '5',
];

const child = crossSpawn('claude', args, {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, CLAUDECODE: '', GIT_PAGER: 'cat', PAGER: 'cat' },
});

let stdout = '';
let stderr = '';
child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

const timer = setTimeout(() => {
  console.log('TIMEOUT (120s) - killing...');
  child.kill();
}, 120000);

child.on('close', (code) => {
  clearTimeout(timer);
  console.log(`Exit code: ${code}`);
  console.log(`Stderr: ${stderr.slice(0, 300) || '(empty)'}`);
  console.log(`Stdout:\n${stdout.slice(0, 500) || '(empty)'}`);
});
