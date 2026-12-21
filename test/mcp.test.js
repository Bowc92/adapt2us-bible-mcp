'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');

function rpc(messages) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    let buf = '';
    const out = [];
    proc.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) out.push(JSON.parse(line));
        if (out.length === messages.filter((m) => m.id !== undefined).length) {
          proc.kill();
          clearTimeout(timer);
          resolve(out.sort((a,b)=>a.id-b.id));
        }
      }
    });
    proc.on('error', reject);
    for (const m of messages) proc.stdin.write(JSON.stringify(m) + '\n');
    const timer = setTimeout(() => { proc.kill(); reject(new Error('timeout')); }, 15000);
  });
}

test('initialize, tools/list, parse_reference round-trip', async () => {
  const res = await rpc([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'parse_reference', arguments: { reference: 'jhon 3:16' } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_versions', arguments: {} } },
  ]);
  assert.strictEqual(res[0].result.serverInfo.name, 'adapt2us-bible-mcp');
  const names = res[1].result.tools.map((t) => t.name);
  assert.ok(names.includes('get_passage'));
  assert.ok(names.includes('search_scripture'));
  const parsed = JSON.parse(res[2].result.content[0].text);
  assert.strictEqual(parsed.normalized, 'John 3:16');
  const versions = JSON.parse(res[3].result.content[0].text);
  assert.strictEqual(versions.versions.length, 11);
});

test('0.2.0 discovery/setup, resources, prompts, version validation', async () => {
  const res = await rpc([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'setup_guide', arguments: { client: 'vscode' } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'openapi_discovery', arguments: {} } },
    { jsonrpc: '2.0', id: 5, method: 'resources/list' },
    { jsonrpc: '2.0', id: 6, method: 'prompts/get', params: { name: 'bible_study', arguments: { topic_or_reference: 'Psalm 23', version: 'KJV' } } },
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_passage', arguments: { reference: 'John 3:16', version: 'XXX' } } },
  ]);
  assert.strictEqual(res[0].result.serverInfo.version, '0.2.0');
  const tools = res[1].result.tools;
  assert.strictEqual(tools.length, 9);
  assert.ok(tools.every((t) => t.annotations && t.annotations.readOnlyHint === true));
  assert.ok(JSON.parse(res[2].result.content[0].text).config.servers.bible);
  assert.strictEqual(JSON.parse(res[3].result.content[0].text).openapi.openapi, '3.1.0');
  assert.strictEqual(res[4].result.resources.length, 3);
  assert.ok(res[5].result.messages[0].content.text.includes('Psalm 23'));
  assert.strictEqual(res[6].result.isError, true);
  assert.ok(res[6].result.content[0].text.includes('Unknown version'));
});
