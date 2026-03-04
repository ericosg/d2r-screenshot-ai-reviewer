import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SCREENSHOTS_DIR = 'C:/Users/eric/Videos/Captures';
const DB_PATH = path.join(__dirname, '..', 'data', 'items.json');
const STATE_PATH = path.join(__dirname, '..', 'data', 'state.json');

// --- Helpers ---

function loadJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function saveJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function isD2RScreenshot(filename) {
  return filename.startsWith('Diablo II') && (filename.endsWith('.png') || filename.endsWith('.jpg'));
}

function getScreenshots() {
  const files = fs.readdirSync(SCREENSHOTS_DIR);
  return files
    .filter(isD2RScreenshot)
    .map((name) => {
      const fullPath = path.join(SCREENSHOTS_DIR, name);
      const stat = fs.statSync(fullPath);
      return { name, path: fullPath, timestamp: stat.mtimeMs };
    })
    .sort((a, b) => b.timestamp - a.timestamp);
}

// --- MCP Server ---

const server = new Server(
  { name: 'd2r-mcp', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'list_d2r_screenshots',
      description:
        'Lists Diablo II Resurrected screenshots from the captures folder, newest first. ' +
        'Pass new_only=true to get only screenshots taken since the last call.',
      inputSchema: {
        type: 'object',
        properties: {
          new_only: {
            type: 'boolean',
            description: 'If true, return only screenshots newer than the last check timestamp.',
          },
        },
      },
    },
    {
      name: 'get_screenshot',
      description:
        'Returns a specific screenshot as an inline image so you can analyze its items. ' +
        'Pass the filename from list_d2r_screenshots.',
      inputSchema: {
        type: 'object',
        properties: {
          filename: { type: 'string', description: 'Screenshot filename to retrieve.' },
        },
        required: ['filename'],
      },
    },
    {
      name: 'get_item_database',
      description: 'Returns all items saved to the persistent item database.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'update_item',
      description:
        'Add or update an item in the persistent item database after analyzing a screenshot. ' +
        'Use this to record keep/vendor/trade decisions.',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'Unique ID for the item (e.g. "dwarf_star_ring_1"). Used to upsert.',
          },
          name: { type: 'string', description: 'Item name (e.g. "Dwarf Star").' },
          quality: {
            type: 'string',
            enum: ['normal', 'magic', 'rare', 'set', 'unique', 'crafted', 'rune', 'runeword'],
          },
          affixes: {
            type: 'array',
            items: { type: 'string' },
            description: 'List of item stats/affixes as strings.',
          },
          decision: {
            type: 'string',
            enum: ['keep', 'vendor', 'trade', 'pending'],
            description: 'What to do with this item.',
          },
          notes: { type: 'string', description: 'Any extra notes about the item.' },
          source_screenshot: { type: 'string', description: 'Screenshot filename this came from.' },
        },
        required: ['id', 'name', 'quality', 'decision'],
      },
    },
    {
      name: 'get_dclone_status',
      description:
        'Returns live Diablo Clone walk progress across all regions and modes ' +
        '(Americas/Europe/Asia, Ladder/Non-Ladder, SC/HC). ' +
        'Progress 1-5 = building, 6 = Diablo Clone walks.',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === 'list_d2r_screenshots') {
    const state = loadJson(STATE_PATH, { last_check: 0 });
    const all = getScreenshots();
    const results = args?.new_only
      ? all.filter((s) => s.timestamp > state.last_check)
      : all;

    // Update last-check timestamp
    saveJson(STATE_PATH, { ...state, last_check: Date.now() });

    return {
      content: [
        {
          type: 'text',
          text: results.length === 0
            ? 'No D2R screenshots found.'
            : JSON.stringify(
                results.map((s) => ({
                  filename: s.name,
                  timestamp: new Date(s.timestamp).toISOString(),
                })),
                null,
                2
              ),
        },
      ],
    };
  }

  if (name === 'get_screenshot') {
    const filename = args?.filename;
    if (!filename) {
      return { content: [{ type: 'text', text: 'Error: filename is required.' }] };
    }

    if (!isD2RScreenshot(filename)) {
      return { content: [{ type: 'text', text: 'Error: not a D2R screenshot.' }] };
    }

    const fullPath = path.join(SCREENSHOTS_DIR, filename);
    if (!fs.existsSync(fullPath)) {
      return { content: [{ type: 'text', text: `Error: file not found: ${filename}` }] };
    }

    const imageData = fs.readFileSync(fullPath);
    const base64 = imageData.toString('base64');

    return {
      content: [
        { type: 'text', text: `Screenshot: ${filename}` },
        { type: 'image', data: base64, mimeType: filename.endsWith('.jpg') ? 'image/jpeg' : 'image/png' },
      ],
    };
  }

  if (name === 'get_item_database') {
    const db = loadJson(DB_PATH, []);
    return {
      content: [
        {
          type: 'text',
          text: db.length === 0
            ? 'Item database is empty.'
            : JSON.stringify(db, null, 2),
        },
      ],
    };
  }

  if (name === 'update_item') {
    const db = loadJson(DB_PATH, []);
    const existing = db.findIndex((item) => item.id === args.id);
    const record = { ...args, updated_at: new Date().toISOString() };

    if (existing >= 0) {
      db[existing] = record;
    } else {
      db.push(record);
    }

    saveJson(DB_PATH, db);
    return {
      content: [{ type: 'text', text: `Saved item: ${args.name} (${args.decision})` }],
    };
  }

  if (name === 'get_dclone_status') {
    try {
      const { default: fetch } = await import('node-fetch');
      const res = await fetch('https://d2runewizard.com/api/diablo-clone-progress/all');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      // Shape the response into something readable
      const rows = Object.entries(data.servers ?? {}).map(([server, info]) => ({
        server,
        progress: info.progress,
        report_time: info.lastUpdate ?? 'unknown',
      }));

      return {
        content: [
          {
            type: 'text',
            text: rows.length === 0
              ? 'No DClone data available.'
              : JSON.stringify(rows, null, 2),
          },
        ],
      };
    } catch (err) {
      return { content: [{ type: 'text', text: `DClone fetch failed: ${err.message}` }] };
    }
  }

  return { content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
