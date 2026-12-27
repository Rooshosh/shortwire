import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { loadCatalog, validateArgs } from '../dist/catalog.js';
import { makeJob, validSignature } from '../dist/signing.js';
import { runJob, Transport } from '../dist/transport.js';
import { serveRelay } from '../dist/relay.js';

const key = 'a'.repeat(64);
function listen(server) { return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port))); }
function close(server) { return new Promise(resolve => server.close(resolve)); }
function json(req) { return new Promise((resolve, reject) => { let s = ''; req.on('data', x => s += x); req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch (e) { reject(e); } }); }); }

test('catalog validation and signing', async () => {
  const catalog = await loadCatalog(); const command = catalog.commands.find(x => x.name === 'volume');
  assert.throws(() => validateArgs(command, {}), /required/); assert.throws(() => validateArgs(command, { level: 101 }), /between/);
  const job = makeJob(key, 'Shortwire Audio', JSON.stringify({ command: 'volume', level: 20 })); assert.equal(validSignature(key, job), true); assert.equal(validSignature('b'.repeat(64), job), false);
});

test('ntfy transport, rate limit, duplicate wake and late answers', async () => {
  const jobs = []; const answers = []; let wakes = 0; let firstJob = true;
  const server = createServer(async (req, res) => {
    if (req.method === 'POST' && req.url.endsWith('-jobs')) { const job = await json(req); if (firstJob) { firstJob = false; res.writeHead(429, { 'retry-after': '0.01' }); res.end(); return; } jobs.push(job); res.writeHead(201); res.end(); return; }
    if (req.method === 'POST' && !req.url.endsWith('-jobs')) { wakes++; if (wakes === 2) setTimeout(() => answers.push({ id: jobs[0].id, ok: true, answer: { wake: wakes } }), 20); res.writeHead(200); res.end(); return; }
    if (req.method === 'GET') { res.setHeader('content-type', 'application/json'); res.end(answers.map(x => JSON.stringify({ message: JSON.stringify(x) })).join('\n')); return; }
    res.writeHead(404); res.end();
  });
  const port = await listen(server); const config = { base: 'sw-test', key, ntfy: `http://127.0.0.1:${port}` }; const job = makeJob(key, 'Shortwire Audio', '{}');
  const answer = await runJob(config, job, 7); assert.equal(answer.ok, true); assert.equal(wakes, 2); assert.equal(jobs.length, 1); await close(server);
});

test('own relay requires key and serves jobs, answers and state', async () => {
  const server = serveRelay(key, '127.0.0.1', 0); await new Promise(resolve => setTimeout(resolve, 20)); const port = server.address().port;
  const bad = await fetch(`http://127.0.0.1:${port}/state`); assert.equal(bad.status, 401);
  const job = makeJob(key, 'Shortwire Audio', '{}'); const config = { base: 'sw-test', key, ntfy: 'http://127.0.0.1:9', relay: `http://127.0.0.1:${port}` };
  const transport = new Transport(config); await transport.submit(job); const jobs = await fetch(`http://127.0.0.1:${port}/jobs`, { headers: { 'X-Shortwire-Key': key } }).then(x => x.json()); assert.equal(jobs[0].id, job.id);
  await fetch(`http://127.0.0.1:${port}/answers`, { method: 'POST', headers: { 'X-Shortwire-Key': key, 'content-type': 'application/json' }, body: JSON.stringify({ id: job.id, ok: true, answer: 'yes' }) }); assert.equal((await transport.answers(job.id)).answer, 'yes');
  assert.equal((await transport.state()).connected, true); await close(server);
});

test('setup writes a private config and MCP answers the basic conversation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'shortwire-')); const path = join(dir, 'config.json');
  const setup = spawn(process.execPath, ['dist/cli.js', 'setup', '--ntfy', 'http://localhost:1234'], { cwd: process.cwd(), env: { ...process.env, SHORTWIRE_CONFIG: path } }); let out = ''; setup.stdout.on('data', x => out += x); assert.equal((await new Promise(resolve => setup.on('exit', code => resolve(code)))), 0); assert.match(out, /Base topic:/); assert.match(out, /Key:/); assert.equal((await stat(path)).mode & 0o777, 0o600);
  const mcp = spawn(process.execPath, ['dist/cli.js', 'mcp'], { cwd: process.cwd(), env: { ...process.env, SHORTWIRE_CONFIG: path } }); let text = ''; mcp.stdout.on('data', x => text += x); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } }) + '\n'); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n'); await new Promise(resolve => setTimeout(resolve, 100)); mcp.kill('SIGINT'); assert.match(text, /"id":1/); assert.match(text, /list_commands/);
});

test('timeouts and phone clock errors are failures', async () => {
  let mode = 'empty';
  const server = createServer(async (req, res) => {
    if (req.method === 'POST') { await new Promise(resolve => { req.resume(); req.on('end', resolve); }); res.writeHead(200); res.end(); return; }
    res.setHeader('content-type', 'application/json'); res.end(mode === 'clock' ? JSON.stringify({ message: JSON.stringify({ id: 'wrong' , ok: false, error: 'clock skew' }) }) : '');
  });
  const port = await listen(server); const config = { base: 'sw-test', key, ntfy: `http://127.0.0.1:${port}` };
  await assert.rejects(() => runJob(config, makeJob(key, 'Shortwire Audio', '{}'), 0.2), /Timed out waiting/);
  mode = 'clock'; const job = makeJob(key, 'Shortwire Audio', '{}');
  const clockServer = createServer(async (req, res) => { if (req.method === 'POST') { req.resume(); res.writeHead(200); res.end(); } else { res.end(JSON.stringify({ message: JSON.stringify({ id: job.id, ok: false, error: 'phone clock differs' }) })); } });
  const clockPort = await listen(clockServer); await assert.rejects(() => runJob({ ...config, ntfy: `http://127.0.0.1:${clockPort}` }, job, 1), /clocks differ/);
  await close(server); await close(clockServer);
});

test('own relay rejects oversized requests', async () => {
  const server = serveRelay(key, '127.0.0.1', 0); await new Promise(resolve => setTimeout(resolve, 20)); const port = server.address().port;
  const response = await fetch(`http://127.0.0.1:${port}/jobs`, { method: 'POST', headers: { 'X-Shortwire-Key': key, 'content-type': 'application/json' }, body: JSON.stringify({ id: 'x', sig: 'x', args: 'x'.repeat(70000) }) });
  assert.equal(response.status, 400); await close(server);
});
