# D2R Screenshot AI Reviewer

An automated screenshot review pipeline for **Diablo II: Resurrected**. Take a screenshot with Windows Game Bar — Claude reviews the item tooltip and tells you whether to keep, vendor, or trade it, with live Traderie price checks and educational tips.

## How It Works

```
Screenshot (PNG)
     │
     ▼
Watcher detects new .png (chokidar)
     │
     ▼
Compress PNG → JPEG 60% (sharp)
     │
     ▼
Spawn `claude -p` with review prompt
     │  - MCP d2r (local stdio) → get_screenshot, update_item
     │  - MCP traderie (remote SSE, optional) → search_listings, get_item_price_history
     ▼
Claude identifies items, checks Traderie prices, returns JSON
     │
     ▼
Parse JSON → log decision + tip → push notification (ntfy.sh)
     │
     ▼
Move JPEG → keep/ vendor/ trade/ unsure/ other/
```

## Architecture

| File | Purpose |
|------|---------|
| `src/index.js` | MCP server (stdio) — screenshot reader, item DB CRUD, DClone status |
| `src/watcher.js` | File watcher (chokidar) — processes new PNGs one at a time |
| `src/prompt.js` | Review prompt — trade value tiers, item base guide, Traderie instructions |
| `src/log.js` | Colored ANSI console output + `watcher.log` |
| `src/compress.js` | PNG → JPEG 60% via sharp |
| `src/notify.js` | Push notifications via ntfy.sh |
| `src/config.js` | .env loader |
| `src/mcp-config.json` | MCP server config (not committed — copy from `mcp-config.example.json`) |
| `batch-review.js` | One-off batch processing of existing screenshots |
| `CLAUDE.md` | Knowledge base read by the claude subprocess on every review |

Data (gitignored):
- `data/items.json` — persistent item database (upserted by `update_item`)
- `data/state.json` — last-seen timestamp for `list_d2r_screenshots`

## Setup

### Prerequisites
- [Node.js](https://nodejs.org) 18+
- [Claude Code CLI](https://claude.ai/code) (`npm install -g @anthropic/claude-code`)
- A Claude API key (`ANTHROPIC_API_KEY` in your environment)
- Windows (Windows Game Bar for screenshots; paths are Windows-style)

### Install

```bash
git clone https://github.com/your-username/d2r-screenshot-ai-reviewer
cd d2r-screenshot-ai-reviewer
npm install
```

### Configure

1. Copy and edit the environment file:
   ```bash
   cp .env.example .env
   ```

   **`CAPTURES_DIR`** — path to your Game Bar screenshots folder.

   On Windows 11, Xbox Game Bar saves screenshots to:
   ```
   C:/Users/<YourWindowsUsername>/Videos/Captures
   ```
   To find your username: open **File Explorer → C:\Users** — your folder is listed there.
   You can also confirm the exact path in Game Bar: press **Win+G → Settings (gear) → Captures → Open folder**.

   **`CLAUDE_MODEL`** — leave as `opus`. Opus is significantly more accurate than Sonnet at reading item name colors (which determine magic/rare/unique quality) and identifying base tiers (Normal vs Exceptional vs Elite). The difference in review quality is noticeable.

2. Copy and edit the MCP config:
   ```bash
   cp src/mcp-config.example.json src/mcp-config.json
   ```
   Update the path in `args` to the absolute path of `src/index.js` on your machine.
   If you have a Traderie MCP server, set its URL; otherwise remove the `traderie` block.

### Run

```bash
npm run watch
```

Take a screenshot in-game with **Win+G → Camera**. The watcher detects the new PNG and reviews it within seconds.

To re-process screenshots that were already moved to subfolders:
```bash
node batch-review.js
```

## MCP Server

The local MCP server (`src/index.js`) exposes these tools to Claude:

| Tool | Description |
|------|-------------|
| `get_screenshot` | Returns a screenshot as an inline image for Claude to analyze |
| `list_d2r_screenshots` | Lists screenshots in the captures folder, newest first |
| `update_item` | Upserts an item record into the persistent database |
| `get_item_database` | Returns all saved item records |
| `get_dclone_status` | Live Diablo Clone walk progress from d2runewizard.com |

## Traderie MCP (Optional)

Add a Traderie MCP server to `src/mcp-config.json` for live market price lookups during review.

**Important**: Remote SSE servers require `"type": "sse"` in the config — without it, Claude Code reports a schema validation error and the tools never register.

```json
{
  "mcpServers": {
    "traderie": {
      "type": "sse",
      "url": "http://YOUR_IP:3099/sse"
    }
  }
}
```

When available, Claude checks `search_listings` and `get_item_price_history` for items that aren't obviously vendor trash. It filters by `Ladder: false` because non-ladder and ladder prices differ significantly (ladder is often worth more).

## Review Output Format

Claude returns a JSON array, one object per item:

```json
[
  {
    "title": "Shako",
    "description": "Elite unique helm, +2 all skills, 10% MF — strong non-ladder demand",
    "action": "trade",
    "traderie_checked": true,
    "tip": "Shako trades for ~Ist on non-ladder. Um for basic rolls, more for 10+ MF."
  }
]
```

Actions: `keep` / `vendor` / `trade` / `unsure` / `other`

The `tip` field is a short educational note per item — what the elite version would be, what makes a GG roll, what runeword a base could hold, etc.

## CLAUDE.md

`CLAUDE.md` is read by the `claude -p` subprocess on every review. It encodes accumulated knowledge about the game, item identification, and known pitfalls so reviews stay accurate across sessions without retraining. Key sections:

- Game version context (D2R Patch 3.0, Reign of the Warlock expansion)
- Item quality color guide (white=normal, blue=magic, yellow=rare, green=set, gold/orange=unique)
- Item base tier reference (Normal / Exceptional / Elite with examples)
- Confirmed Traderie prices for non-ladder softcore
- Vendor / Trade / Keep criteria
- Known pitfalls (see below)

## Push Notifications

Uses [ntfy.sh](https://ntfy.sh) for push notifications. Set `NTFY_TOPIC` in `.env`. Install the ntfy app on your phone and subscribe to your topic.

- Keep / Trade → priority High (4)
- Vendor → priority Low (2)
- Other → Normal (3)

**Note**: HTTP headers are Latin-1 only — emoji cannot appear in the `Title` header (causes a ByteString error). Emoji go in the tags field instead.

## Game Context (D2R Patch 3.0 — Reign of the Warlock)

This project targets the current patch. Key additions relevant to item review:

- **Warlock class**: Grimoires (offhand books, Normal/Exceptional/Elite), skill trees: Demonic Binding, Arts of Chaos, Eldritch Weapons
- **Daggers** now roll Warlock staff mods (+1-3 random Warlock skills)
- **New runewords**: Coven (3os helm), Void/Ritual (daggers), Authority (armor), Vigilance (shield/grimoire)
- **New uniques**: Hellwarden's Will, Sling Ring, Opalvein, Dreadfang, Bloodpact Shard, Wraithstep
- **New sets**: Bane's Garments (Warlock 5pc), Horazon's Splendor (all-class 5pc)
- **New endgame**: Colossal Ancients (5 statues from terrorized act bosses)
- **QoL**: Loot filters, stackable gem/rune stash tabs, choosable terror zones

## Running `claude -p` as a Subprocess

This project drives Claude non-interactively from Node.js using `claude -p` (print mode). The pattern is reusable for any automation that needs Claude to process something and return structured output. Here is everything we learned getting it working reliably.

### The full invocation

```js
import crossSpawn from 'cross-spawn';

const child = crossSpawn('claude', [
  '-p', prompt,
  '--mcp-config', '/path/to/mcp-config.json',
  '--dangerously-skip-permissions',
  '--no-session-persistence',
  '--allowedTools', 'mcp__yourserver__tool1,mcp__yourserver__tool2',
  '--model', 'claude-opus-4-6',
  '--output-format', 'text',
  '--max-turns', '10',
], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, CLAUDECODE: '', GIT_PAGER: 'cat', PAGER: 'cat' },
});
```

### Why each flag and env var is needed

**`-p <prompt>`**
Print mode — Claude runs non-interactively, processes the prompt, writes output to stdout, and exits. No conversation loop, no UI.

**`--dangerously-skip-permissions`**
In interactive mode, Claude prompts the user to approve each tool call ("Allow mcp__d2r__get_screenshot?"). In a subprocess there is no user to approve anything, so the process hangs forever. This flag auto-approves all tool calls.

It sounds scary, but it is safe when combined with `--allowedTools` — that flag is the actual security boundary.

**`--allowedTools <comma-separated list>`**
Whitelists exactly which tools the subprocess can call. Claude will refuse to use any tool not on this list, even with `--dangerously-skip-permissions`. Keep this list as narrow as possible — only the tools the subprocess genuinely needs.

Example: `mcp__d2r__get_screenshot,mcp__d2r__update_item`

**`--mcp-config <path>`**
Points to a JSON file defining which MCP servers to connect to for this subprocess. Separate from Claude Code's global MCP config — the subprocess gets its own isolated set of tools. See `src/mcp-config.example.json`.

**`--no-session-persistence`**
Prevents the subprocess from reading or writing Claude Code session state. Without this, each subprocess would try to continue the last interactive session, which produces wrong results and can cause conflicts when multiple subprocesses run.

**`--output-format text`**
Makes Claude write plain text to stdout. Without this, output may include ANSI formatting or structured wrappers that interfere with parsing.

**`--max-turns <n>`**
Caps the number of agentic turns (prompt → tool call → result → ...). Prevents runaway loops if Claude gets confused. 10 is enough for a screenshot review that may need a Traderie price lookup.

**`--model <model-id>`**
Explicitly set the model. Do not rely on the default — it can change. Use the full model ID or short alias (`opus`, `sonnet`). For vision tasks, `opus` is significantly more accurate than `sonnet`.

**`CLAUDECODE: ''` in env**
Claude Code sets a `CLAUDECODE` environment variable on itself. When the child process inherits this, it detects that it is running inside another Claude Code session and rejects the call. Blanking it in the spawned env (while still spreading `...process.env` so PATH etc. are inherited) prevents this detection.

**`GIT_PAGER: 'cat'` and `PAGER: 'cat'`**
Prevents git or any pager-aware tool from launching an interactive pager (less, more) if Claude happens to run a command that triggers one. Without this, a pager can hang the subprocess indefinitely.

**`cross-spawn` instead of `child_process.spawn`**
On Windows, the built-in `spawn` does not correctly quote arguments that contain spaces or special characters — the long prompt string will be mangled. `cross-spawn` is a drop-in replacement that handles Windows argument escaping correctly. On Linux/Mac it behaves identically to the built-in.

### Structured output pattern

Instruct Claude in the prompt to return **only** a JSON array — no markdown, no explanation. Then parse defensively with multiple fallbacks, because Claude will occasionally:
- Wrap output in triple-backtick code fences (strip them before parsing)
- Add `**bold**` markdown to item names (strip `*` before regex matching)
- Return prose instead of JSON when confused (prose fallback)

```js
function tryParseJson(text) {
  let cleaned = text.replace(/```json?\s*/g, '').replace(/```\s*/g, '').trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1) return null;
  try {
    const arr = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(arr) && arr.length > 0 ? arr : null;
  } catch { return null; }
}
```

### CLAUDE.md for the subprocess

Place a `CLAUDE.md` file in the directory where you invoke `claude -p` (or in an ancestor directory). Claude reads this file at the start of every session. Use it to encode domain knowledge, output format rules, and known pitfalls so the subprocess stays accurate across invocations without you needing to stuff everything into the prompt.

In this project, `CLAUDE.md` holds: game context, item quality color guide, base tier reference, confirmed prices, and a lessons-learned section. The prompt stays focused on the task; the CLAUDE.md holds the background knowledge.

## Lessons Learned / Known Issues

Hard-won fixes baked into the current codebase:

**Item quality detection**
Claude reads quality from the item name **color** in the tooltip, not from affixes. The prompt explicitly instructs this. Switching from Sonnet to Opus significantly improved accuracy — Sonnet was misreading yellow names as blue (rare as magic).

**Item base tier confusion**
Dimensional Blade is Exceptional, not Elite. Phase Blade is Elite. The prompt includes a full Normal/Exceptional/Elite tier table with named examples to prevent misidentification.

**NPC hallucination**
Earlier prompts listed NPC names (Fara, Charsi, Akara) as context. This caused the model to fabricate "Fara's shop" on screenshots that only showed player inventory. Fix: removed the NPC name list. The prompt now says *"Only mention a shop NPC if you actually SEE the NPC name in the screenshot."*

**Trade value calibration (Rattlecage)**
Rattlecage (unique Chain Mail, 25% Crushing Blow) was being vendored. Traderie non-ladder shows consistent Ist-level demand — it is a popular merc armor for physical damage builds. Added explicitly to the TRADE tier.

**"No trade value" false positive**
The prose fallback parser was matching the phrase "no trade value" as `action=trade`. Fix: vendor keywords are checked before trade keywords.

**Claude bold markdown in output**
Claude occasionally wraps text in `**bold**`. The legacy format parser strips all `*` characters before regex matching.

**MCP SSE transport**
Remote MCP servers need `"type": "sse"` in the config object. Without it, Claude Code's `/doctor` reports a schema validation error and the tools are never registered. This is not obvious from the documentation.

**Nested Claude sessions**
When `watcher.js` spawns `claude -p`, the child must have `CLAUDECODE=''` in its environment. Without this, Claude Code detects a nested session and rejects the call.

**Windows argument quoting**
Uses `cross-spawn` instead of built-in `child_process.spawn` for correct Windows argument escaping.

**Watcher watches ALL .png files**
Windows Game Bar names screenshots after the focused window title — not always "Diablo II Resurrected". The watcher triggers on any `.png` added to the captures folder (depth:0). Only `.png` is watched (not `.jpg`) to avoid double-processing after compression.

## License

MIT
