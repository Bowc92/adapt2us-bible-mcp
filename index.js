#!/usr/bin/env node
'use strict';

// adapt2us-bible-mcp — Model Context Protocol server for scripture.
// Gives Claude, ChatGPT, Cursor, VS Code and any MCP client:
//   - forgiving reference parsing (typos, spoken forms, abbreviations)
//   - passage lookup in 11 public-domain / open versions
//   - full-text scripture search
// Text comes from the live ADAPT2US Bible API (bible.adapt2us.com).
// No API key. MIT licensed. By ADAPT2US — https://adapt2us.com

const readline = require('node:readline');
const { ToolRegistry } = require('adapt2us-agent-connector');
const { parseReference } = require('adapt2us-bible-ref');

const API_BASE = (process.env.ADAPT2US_BIBLE_API || 'https://bible.adapt2us.com').replace(/\/$/, '');
const VERSIONS = ['WEB', 'BSB', 'MSB', 'FBV', 'BBE', 'ULB', 'LSV', 'KJV', 'ASV', 'YLT', 'DBY'];

async function api(path) {
  const res = await fetch(API_BASE + path, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Bible API ${res.status} for ${path}`);
  return res.json();
}

const registry = new ToolRegistry();

registry.register('get_passage', {
  description:
    'Get Bible passage text by reference. Forgiving input: typos ("jhon 3:16"), ' +
    'spoken forms ("John three sixteen", "first john 2"), abbreviations ("Jn 3:16"), ' +
    'ranges ("Romans 8:28-30") and whole chapters ("Psalm 23") all work. ' +
    'Versions: ' + VERSIONS.join(', ') + ' (default WEB).',
  parameters: {
    type: 'object',
    properties: {
      reference: { type: 'string', description: 'Bible reference, e.g. "John 3:16"' },
      version: { type: 'string', description: 'Version code, one of ' + VERSIONS.join(', ') },
    },
    required: ['reference'],
  },
  handler: async ({ reference, version }) => {
    const parsed = parseReference(reference);
    const ref = parsed && parsed.normalized ? parsed.normalized : reference;
    const v = (version || 'WEB').toUpperCase();
    return api(`/app/api/passage?ref=${encodeURIComponent(ref)}&version=${encodeURIComponent(v)}`);
  },
});

registry.register('search_scripture', {
  description:
    'Full-text search across a Bible version. Returns matching verses with references. ' +
    'Use for topical questions ("verses about faith", "where does it say...").',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Words or phrase to search for' },
      version: { type: 'string', description: 'Version code, one of ' + VERSIONS.join(', ') },
      book: { type: 'string', description: 'Optional book name to limit the search, e.g. "Romans"' },
    },
    required: ['query'],
  },
  handler: async ({ query, version, book }) => {
    const v = (version || 'WEB').toUpperCase();
    let path = `/app/api/search?q=${encodeURIComponent(query)}&version=${encodeURIComponent(v)}`;
    if (book) path += `&book=${encodeURIComponent(book)}`;
    return api(path);
  },
});

registry.register('parse_reference', {
  description:
    'Parse and normalize a Bible reference without fetching text. Handles typos, ' +
    'spoken forms and abbreviations. Returns book, chapter, verse range and the ' +
    'canonical reference string.',
  parameters: {
    type: 'object',
    properties: {
      reference: { type: 'string', description: 'Reference to parse, e.g. "jhon 3:16"' },
    },
    required: ['reference'],
  },
  handler: async ({ reference }) => {
    const parsed = parseReference(reference);
    if (!parsed) return { error: `Could not parse reference: ${reference}` };
    return parsed;
  },
});

registry.register('list_books', {
  description: 'List all 66 books of the Bible with chapter counts.',
  parameters: { type: 'object', properties: {} },
  handler: async () => api('/app/api/books'),
});

registry.register('list_versions', {
  description: 'List the Bible versions available in full through this server.',
  parameters: { type: 'object', properties: {} },
  handler: async () => ({
    versions: VERSIONS,
    note:
      'All 11 are public-domain or open-licensed with attribution. Licensed ' +
      'translations (NIV, ESV, NLT, CSB) are not bundled; read them at ' +
      'https://bible.adapt2us.com/app',
  }),
});

const DAILY = [
  'Psalm 118:24', 'Lamentations 3:22-23', 'Philippians 4:13', 'Isaiah 40:31',
  'Joshua 1:9', 'Psalm 19:14', 'Micah 6:8', 'Galatians 5:22-23',
  'Psalm 46:1', 'Romans 15:13', 'Proverbs 3:5-6', 'John 15:5',
  'Psalm 121:1-2', 'Zephaniah 3:17', 'Colossians 3:23', 'Psalm 90:12',
  'Matthew 11:28', 'Isaiah 41:10', 'Psalm 37:4', 'Hebrews 11:1',
  'Psalm 23:1', 'Romans 8:28', 'Jeremiah 29:11', 'Psalm 139:14',
  'John 3:16', 'Psalm 51:10', 'Ephesians 2:8-9', 'Psalm 27:1',
  'Matthew 5:16', 'Psalm 100:4', '1 Corinthians 13:4-7',
];

registry.register('verse_of_the_day', {
  description: 'Get a verse of the day (rotates daily) with its text.',
  parameters: {
    type: 'object',
    properties: {
      version: { type: 'string', description: 'Version code, one of ' + VERSIONS.join(', ') },
    },
  },
  handler: async ({ version }) => {
    const day = Math.floor(Date.now() / 86400000);
    const ref = DAILY[day % DAILY.length];
    const v = (version || 'WEB').toUpperCase();
    return api(`/app/api/passage?ref=${encodeURIComponent(ref)}&version=${encodeURIComponent(v)}`);
  },
});

// ---- MCP stdio transport (newline-delimited JSON-RPC 2.0) ----

const SERVER_INFO = { name: 'adapt2us-bible-mcp', version: '0.1.0' };

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notification
  try {
    let result;
    if (method === 'initialize') {
      result = {
        protocolVersion: (params && params.protocolVersion) || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      };
    } else if (method === 'ping') {
      result = {};
    } else if (method === 'tools/list') {
      result = {
        tools: registry.definitions().map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.parameters,
        })),
      };
    } else if (method === 'tools/call') {
      const out = await registry.call(params.name, params.arguments || {});
      result = {
        content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
        isError: Boolean(out && out.error),
      };
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
      return;
    }
    send({ jsonrpc: '2.0', id, result });
  } catch (err) {
    if (method === 'tools/call') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: String(err && err.message ? err.message : err) }],
          isError: true,
        },
      });
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32603, message: String(err && err.message ? err.message : err) } });
    }
  }
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try { msg = JSON.parse(trimmed); } catch { return; }
    handle(msg);
  });
}

module.exports = { registry, SERVER_INFO };
