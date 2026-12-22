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
const { ToolRegistry, READ_ONLY } = require('adapt2us-agent-connector');
const READ_ONLY_ANNOTATIONS = READ_ONLY || { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const { parseReference } = require('adapt2us-bible-ref');

const API_BASE = (process.env.ADAPT2US_BIBLE_API || 'https://bible.adapt2us.com').replace(/\/$/, '');
const VERSIONS = ['WEB', 'BSB', 'MSB', 'FBV', 'BBE', 'ULB', 'LSV', 'KJV', 'ASV', 'YLT', 'DBY'];

async function api(path) {
  const res = await fetch(API_BASE + path, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Bible API ${res.status} for ${path}`);
  return res.json();
}

function checkedVersion(version) {
  const v = String(version || 'WEB').toUpperCase();
  if (!VERSIONS.includes(v)) {
    throw new Error(`Unknown version "${version}". Available: ${VERSIONS.join(', ')}`);
  }
  return v;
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
      version: { type: 'string', enum: VERSIONS, description: 'Version code (default WEB)' },
    },
    required: ['reference'],
  },
  handler: async ({ reference, version }) => {
    const parsed = parseReference(reference);
    const ref = parsed && parsed.normalized ? parsed.normalized : reference;
    const v = checkedVersion(version);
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
      version: { type: 'string', enum: VERSIONS, description: 'Version code (default WEB)' },
      book: { type: 'string', description: 'Optional book name to limit the search, e.g. "Romans"' },
      limit: { type: 'number', description: 'Max results to return (1-100)' },
    },
    required: ['query'],
  },
  handler: async ({ query, version, book, limit }) => {
    const v = checkedVersion(version);
    let path = `/app/api/search?q=${encodeURIComponent(query)}&version=${encodeURIComponent(v)}`;
    if (book) path += `&book=${encodeURIComponent(book)}`;
    const data = await api(path);
    if (limit && data && Array.isArray(data.results)) {
      const n = Math.max(1, Math.min(100, Math.floor(limit)));
      return { ...data, results: data.results.slice(0, n), truncated_to: n };
    }
    return data;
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
      version: { type: 'string', enum: VERSIONS, description: 'Version code (default WEB)' },
    },
  },
  handler: async ({ version }) => {
    const day = Math.floor(Date.now() / 86400000);
    const ref = DAILY[day % DAILY.length];
    const v = checkedVersion(version);
    return api(`/app/api/passage?ref=${encodeURIComponent(ref)}&version=${encodeURIComponent(v)}`);
  },
});


const OPENAPI = require('./openapi.json');

registry.register('setup_guide', {
  description: 'Install/config snippet for a specific MCP client.',
  parameters: {
    type: 'object',
    properties: { client: { type: 'string',
      enum: ['claude-code', 'claude-desktop', 'cursor', 'vscode', 'chatgpt', 'generic'] } },
    required: ['client'],
  },
  handler: async ({ client }) => {
    const json = { mcpServers: { bible: { command: 'npx', args: ['-y', 'adapt2us-bible-mcp'] } } };
    const guides = {
      'claude-code': { command: 'claude mcp add bible -- npx -y adapt2us-bible-mcp' },
      'claude-desktop': { config_file: 'claude_desktop_config.json', config: json },
      cursor: { config_file: '.cursor/mcp.json', config: json },
      vscode: { config_file: '.vscode/mcp.json',
        config: { servers: { bible: { command: 'npx', args: ['-y', 'adapt2us-bible-mcp'] } } } },
      chatgpt: { note: 'Use a ChatGPT surface that supports custom MCP connectors and add a bridge running: npx -y adapt2us-bible-mcp. Availability depends on your ChatGPT plan/workspace.' },
      generic: { command: 'npx', args: ['-y', 'adapt2us-bible-mcp'], config: json },
    };
    return { client, package: 'adapt2us-bible-mcp',
      npm: 'https://www.npmjs.com/package/adapt2us-bible-mcp', ...guides[client] };
  },
});

registry.register('openapi_discovery', {
  description: 'Bundled OpenAPI 3.1 document for the verified public read-only Bible endpoints (import with adapt2us-agent-connector toolsFromOpenAPI).',
  parameters: { type: 'object', properties: {} },
  handler: async () => ({
    note: 'Bundled with this package. Only verified public GET endpoints; no accounts or writes.',
    import_with: "const { registerOpenAPI } = require('adapt2us-agent-connector'); registerOpenAPI(registry, openapi);",
    openapi: OPENAPI,
  }),
});

registry.register('mcp_discovery', {
  description: 'MCP registry/discovery metadata, safety model and related ADAPT2US packages.',
  parameters: { type: 'object', properties: {} },
  handler: async () => ({
    registry_name: 'io.github.Bowc92/adapt2us-bible-mcp',
    server: { name: 'adapt2us-bible-mcp', version: '0.2.0', transport: 'stdio' },
    safety: 'Every tool is read-only (readOnlyHint), no API key, no account access. ' +
      'Bring your own MCP client/model (BYOK); this server calls no model.',
    install: 'npx -y adapt2us-bible-mcp',
    reader: 'https://bible.adapt2us.com/app',
    resources: ['bible://versions', 'bible://openapi.json', 'bible://setup'],
    prompts: ['bible_study', 'verse_reflection'],
    related: ['adapt2us-mcp', 'adapt2us-bible-ref', 'adapt2us-bible-search', 'adapt2us-agent-connector']
      .map((name) => ({ name, npm: `https://www.npmjs.com/package/${name}`,
        github: `https://github.com/Bowc92/${name}` })),
  }),
});

const RESOURCES = [
  { uri: 'bible://versions', name: 'Bible versions', mimeType: 'application/json',
    description: '11 open versions available in full',
    text: async () => JSON.stringify(await registry.call('list_versions', {}), null, 2) },
  { uri: 'bible://openapi.json', name: 'ADAPT2US Bible public read API (OpenAPI 3.1)',
    mimeType: 'application/json', description: 'Verified public GET endpoints only',
    text: () => JSON.stringify(OPENAPI, null, 2) },
  { uri: 'bible://setup', name: 'MCP setup guide', mimeType: 'application/json',
    description: 'Install snippets per client',
    text: async () => JSON.stringify(await registry.call('setup_guide', { client: 'generic' }), null, 2) },
];

const PROMPTS = [
  { name: 'bible_study', description: 'Study a passage or topic with scripture text',
    arguments: [{ name: 'topic_or_reference', description: 'Reference or topic', required: true },
      { name: 'version', description: 'Version code, e.g. KJV', required: false }],
    text: ({ topic_or_reference, version }) => `Study "${topic_or_reference}"${version ? ` in the ${version}` : ''}. Use parse_reference/get_passage if it is a reference, otherwise search_scripture. Quote the text with version and attribution, explain context plainly, and offer cross-references.` },
  { name: 'verse_reflection', description: 'Verse of the day with a short reflection prompt',
    arguments: [],
    text: () => 'Use verse_of_the_day, show the verse with attribution, then ask me one reflection question. Keep it warm and brief.' },
];

// ---- MCP stdio transport (newline-delimited JSON-RPC 2.0) ----

const SERVER_INFO = { name: 'adapt2us-bible-mcp', version: '0.2.0' };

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
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: SERVER_INFO,
      };
    } else if (method === 'ping') {
      result = {};
    } else if (method === 'tools/list') {
      result = {
        tools: registry.definitions().map((t) => ({
          name: t.name,
          ...(t.title ? { title: t.title } : {}),
          description: t.description,
          inputSchema: t.parameters,
          annotations: t.annotations || READ_ONLY_ANNOTATIONS,
        })),
      };
    } else if (method === 'resources/list') {
      result = { resources: RESOURCES.map(({ uri, name, description, mimeType }) =>
        ({ uri, name, description, mimeType })) };
    } else if (method === 'resources/read') {
      const resource = RESOURCES.find((r) => r.uri === (params && params.uri));
      if (!resource) throw new Error(`unknown resource: ${params && params.uri}`);
      result = { contents: [{ uri: resource.uri, mimeType: resource.mimeType,
        text: typeof resource.text === 'function' ? await resource.text() : resource.text }] };
    } else if (method === 'prompts/list') {
      result = { prompts: PROMPTS.map(({ name, description, arguments: args }) =>
        ({ name, description, arguments: args || [] })) };
    } else if (method === 'prompts/get') {
      const prompt = PROMPTS.find((p) => p.name === (params && params.name));
      if (!prompt) throw new Error(`unknown prompt: ${params && params.name}`);
      result = { description: prompt.description,
        messages: [{ role: 'user', content: { type: 'text',
          text: prompt.text((params && params.arguments) || {}) } }] };
    } else if (method === 'tools/call') {
      const out = await registry.call(params.name, params.arguments || {});
      result = {
        content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
        ...(out && typeof out === 'object' && !Array.isArray(out) ? { structuredContent: out } : {}),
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

module.exports = { registry, SERVER_INFO, RESOURCES, PROMPTS };
