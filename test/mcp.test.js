import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { Catalog } from '../dist/catalog.js';
import { serveMcp } from '../dist/mcp.js';

const catalog = await Catalog.load(new URL('catalog.json', import.meta.url));
const NEW = { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } };

/** A client: `ask` sends a request and waits for the reply with its id. */
function client(phone) {
  const input = new PassThrough(), output = new PassThrough(), waiting = new Map(), all = [];
  serveMcp(phone, catalog, input, output);
  createInterface({ input: output }).on('line', line => {
    const reply = JSON.parse(line);
    all.push(reply);
    waiting.get(reply.id)?.(reply);
  });
  let id = 0;
  const write = message => input.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  const ask = (method, params) => new Promise(resolve => { waiting.set(++id, resolve); write({ id, method, params }); });
  return { ask, write, raw: text => input.write(text), all, last: () => id };
}
const phone = { run: async (name, args) => ({ name, args }) };
const call = (name, args, more = {}) => ['tools/call', { name, arguments: args, ...more }];

test('a client that starts with initialize gets a version both know', async () => {
  const { ask } = client(phone);
  assert.equal((await ask('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18');
  assert.equal((await ask('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-11-25');
  const { result } = await ask('tools/list');
  assert.deepEqual(result.tools.map(t => t.name), ['list_commands', 'read_phone', 'change_phone']);
  assert.deepEqual((await ask('ping')).result, {});
});

test('a client that names the version in each request gets the newer kind of reply', async () => {
  const { ask } = client(phone);
  const { result } = await ask('server/discover', NEW);
  assert.ok(result.supportedVersions.includes('2026-07-28'));
  assert.equal(result.resultType, 'complete');
  const tools = (await ask('tools/list', NEW)).result;
  assert.ok(tools.ttlMs > 0 && tools.cacheScope === 'public');
  const { error } = await ask('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } });
  assert.equal(error.code, -32022);
  assert.equal(error.data.requested, '1900-01-01');
});

test('commands are listed, read and changed', async () => {
  const { ask } = client(phone);
  const text = async (...args) => (await ask(...call(...args))).result.content[0].text;
  assert.equal(await text('list_commands', { filter: 'volume' }), '! volume level=0-100 - Set the volume');
  assert.equal(await text('read_phone', { command: 'battery' }), '{"name":"battery","args":{}}');
  assert.equal(await text('change_phone', { command: 'volume', args: { level: 5 } }), '{"name":"volume","args":{"level":5}}');
});

test('the tool that only reads cannot change anything', async () => {
  const { ask } = client(phone);
  const { result } = await ask(...call('read_phone', { command: 'volume', args: { level: 5 } }));
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /change_phone/);
});

test('a failed command is a result the model can read; a wrong tool is an error', async () => {
  const { ask } = client({ run: async () => { throw new Error('The phone did not answer'); } });
  const { result } = await ask(...call('read_phone', { command: 'battery' }));
  assert.equal(result.isError, true);
  assert.equal((await ask(...call('nothing', {}))).error.code, -32602);
  assert.equal((await ask('no/such')).error.code, -32601);
});

test('a cancelled call stops and gets no reply', async () => {
  let stopped = false;
  const { ask, write, all, last } = client({ run: (name, args, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => { stopped = true; reject(signal.reason); })) });
  void ask(...call('read_phone', { command: 'battery' }));
  const id = last();
  write({ method: 'notifications/cancelled', params: { requestId: id } });
  await ask('ping');
  assert.equal(stopped, true);
  assert.ok(!all.some(reply => reply.id === id));
});

test('a line that is not JSON gets an error, and the next one works', async () => {
  const { ask, raw, all } = client(phone);
  raw('nonsense\n');
  await ask('ping');
  assert.equal(all[0].error.code, -32700);
});
