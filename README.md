# d2r-mcp

Automated Diablo II: Resurrected item review system. Take a screenshot in-game and get a push notification on your phone with a keep/vendor/trade decision within seconds.

## How it works

1. You press Print Screen in D2R — game saves a PNG to `C:/Users/eric/Videos/Captures/`
2. The watcher detects the new file
3. It compresses the PNG to JPEG (60% quality, ~9-17 MB → ~0.7 MB)
4. It spawns `claude -p` with the d2r MCP tools to review the screenshot
5. Claude identifies items, evaluates them for Necromancer / Barbarian, and records decisions in `data/items.json`
6. The result is pushed to your phone via ntfy.sh

## Project structure

```
d2r-mcp/
├── src/
│   ├── index.js          # MCP server — tools used by Claude CLI and Claude Code
│   ├── watcher.js        # File watcher — detects new screenshots, drives the pipeline
│   ├── compress.js       # PNG → JPEG conversion (sharp, 60% quality)
│   ├── notify.js         # ntfy.sh push notification helper
│   ├── config.js         # .env loader
│   └── mcp-config.json   # MCP server config passed to `claude -p --mcp-config`
├── data/
│   ├── items.json        # Persistent item database (git-tracked)
│   └── state.json        # Last-check timestamp (git-ignored)
├── .env                  # Local config (git-ignored, see .env.example)
├── .env.example          # Config template
└── package.json
```

## MCP tools (src/index.js)

| Tool | Description |
|---|---|
| `list_d2r_screenshots` | Lists all D2R screenshots newest-first; `new_only=true` returns only ones since last call |
| `get_screenshot` | Returns a screenshot as a base64 image (accepts `.png` and `.jpg`) |
| `get_item_database` | Returns all saved items from `data/items.json` |
| `update_item` | Upserts an item record (id, name, quality, affixes, decision, notes) |
| `get_dclone_status` | Live Diablo Clone walk progress from d2runewizard.com |

## Dependencies

| Package | Version | Purpose |
|---|---|---|
| `@modelcontextprotocol/sdk` | ^1.0.0 | MCP server framework |
| `chokidar` | ^4.0.3 | File system watcher |
| `sharp` | ^0.34.5 | PNG → JPEG compression |
| `node-fetch` | ^3.3.2 | HTTP for ntfy.sh and dclone API |

## Setup

### 1. Install dependencies

```bash
cd C:/sandbox/d2r-mcp
npm install
```

### 2. Configure .env

```bash
cp .env.example .env
```

Edit `.env`:

```
NTFY_TOPIC=d2r-items-<your-suffix>   # unique topic name for ntfy.sh
CAPTURES_DIR=C:/Users/eric/Videos/Captures
CLAUDE_MODEL=sonnet
MAX_TURNS=10
```

### 3. Set up phone notifications

1. Install the **ntfy** app (iOS / Android — free)
2. Subscribe to the topic name you set in `NTFY_TOPIC`
3. Test it: `curl -d "test" https://ntfy.sh/YOUR_TOPIC`

Notification priority:
- **keep** / **trade** → high priority (4)
- **vendor** → low priority (2)

### 4. Start the watcher

```bash
npm run watch
```

The watcher starts monitoring the captures folder. Take a screenshot in D2R — the full pipeline fires automatically.

## Manual / one-off review (Claude Code)

With the MCP server configured in Claude Code's settings, you can ask it to review screenshots directly in chat. The same `get_screenshot` / `update_item` tools are used.

## Item database

`data/items.json` is an array of item records:

```json
{
  "id": "dwarf_star_ring_1",
  "name": "Dwarf Star",
  "quality": "unique",
  "affixes": ["+40 to Life", "Fire Absorb +15%", "Magic Damage Reduced by 12", "..."],
  "decision": "keep",
  "notes": "Fire absorb great for Necro vs Diablo/fire areas.",
  "source_screenshot": "Diablo II_ Resurrected 25_02_2026 2_27_59 PM.jpg",
  "updated_at": "2026-03-04T00:00:00.000Z"
}
```

Valid decisions: `keep` | `vendor` | `trade` | `pending`

## Image compression note

D2R screenshots are saved as PNG and can be 9–18 MB each, which exceeds the Claude API image limit (20 MB, sometimes hit at lower sizes in practice). The watcher automatically converts each PNG to JPEG at 60% quality before sending it to Claude, reducing file size to ~0.7 MB. The original PNG is deleted after conversion.

To compress a batch of existing PNGs manually:

```js
// one-liner via node
import sharp from 'sharp';
import fs from 'fs';
const f = 'C:/Users/eric/Videos/Captures/Diablo II_ Resurrected ...png';
await sharp(f).jpeg({ quality: 60 }).toFile(f.replace('.png', '.jpg'));
fs.unlinkSync(f);
```
