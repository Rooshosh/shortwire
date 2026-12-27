import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import type { Answer, Job } from './types.js';

const LIMIT = 64 * 1024;
function same(a: string, b: string): boolean { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }
function send(res: ServerResponse, status: number, value: unknown): void { const text = JSON.stringify(value); res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' }); res.end(text); }
async function body(req: IncomingMessage): Promise<string> { let size = 0; const chunks: Buffer[] = []; for await (const chunk of req) { const b = Buffer.from(chunk); size += b.length; if (size > LIMIT) throw new Error('request too large'); chunks.push(b); } return Buffer.concat(chunks).toString('utf8'); }
export function serveRelay(key: string, host = '127.0.0.1', port = 8787): ReturnType<typeof createServer> {
  const jobs = new Map<string, Job>(); const answers = new Map<string, Answer>(); const started = Date.now();
  const server = createServer(async (req, res) => {
    try {
      const supplied = String(req.headers['x-shortwire-key'] || ''); if (!same(supplied, key)) { send(res, 401, { error: 'wrong key' }); return; }
      const url = new URL(req.url || '/', `http://${host}`);
      if (req.method === 'POST' && url.pathname === '/jobs') { const value = JSON.parse(await body(req)) as Job; if (!value.id || !value.sig) { send(res, 400, { error: 'invalid job' }); return; } jobs.set(value.id, value); send(res, 201, { ok: true }); return; }
      if (req.method === 'GET' && url.pathname === '/jobs') { send(res, 200, [...jobs.values()]); return; }
      if (req.method === 'POST' && url.pathname === '/answers') { const value = JSON.parse(await body(req)) as Answer; if (!value.id || typeof value.ok !== 'boolean') { send(res, 400, { error: 'invalid answer' }); return; } answers.set(value.id, value); send(res, 201, { ok: true }); return; }
      if (req.method === 'GET' && url.pathname === '/answers') { const id = url.searchParams.get('id'); if (id) { const value = answers.get(id); if (!value) { res.writeHead(404); res.end(); } else send(res, 200, value); } else send(res, 200, [...answers.values()]); return; }
      if (req.method === 'GET' && url.pathname === '/state') { send(res, 200, { connected: true, uptime: Math.floor((Date.now() - started) / 1000), jobs: jobs.size, answers: answers.size }); return; }
      send(res, 404, { error: 'not found' });
    } catch (e) { send(res, 400, { error: e instanceof Error ? e.message : 'bad request' }); }
  });
  server.listen(port, host); return server;
}
