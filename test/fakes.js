// Stand-ins for ntfy, for Bark's server and for the phone. The phone knows only what a person pastes into it: the setup line.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { sign, signReply } from '../dist/job.js';

export const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));

/** Like ntfy.sh on 27 December 2026: a request without poll=1 stays open, and more than 4,096 bytes become a file. */
export async function fakeNtfy() {
  const topics = new Map(), files = new Map(), listeners = new Set();
  const ntfy = { published: [], polls: 0, refuse: [], onPublish: () => {} };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, ntfy.url);
    const [, topic, part] = url.pathname.split('/');
    const reply = (status, body) => response.writeHead(status).end(typeof body === 'string' ? body : JSON.stringify(body));
    if (topic === 'v1') return reply(200, { healthy: true });
    if (topic === 'file') return reply(200, files.get(part));
    if (!topics.has(topic)) topics.set(topic, []);
    const kept = topics.get(topic);

    if (request.method === 'POST') {
      let text = '';
      for await (const chunk of request) text += chunk;
      if (ntfy.refuse.length) return reply(429, { code: 42901, http: 429, error: ntfy.refuse.shift() });
      const message = { id: randomBytes(6).toString('hex'), time: Math.floor(Date.now() / 1000), event: 'message', topic, message: text };
      message.pushed = request.headers.firebase !== 'no' && url.searchParams.get('firebase') !== 'no';
      if (Buffer.byteLength(text) > 4096) {
        files.set(message.id, text);
        message.message = 'You received a file: attachment.txt';
        message.attachment = { name: 'attachment.txt', size: text.length, url: `${ntfy.url}/file/${message.id}` };
      }
      kept.push(message);
      ntfy.published.push(message);
      for (const l of listeners) if (l.topic === topic) l.response.write(JSON.stringify(message) + '\n');
      ntfy.onPublish(message);
      return reply(200, message);
    }

    const since = url.searchParams.get('since') ?? 'all';
    const at = kept.findIndex(m => m.id === since);
    const from = /^\d{9,}$/.test(since) ? Number(since) : 0;
    const old = at >= 0 ? kept.slice(at + 1) : kept.filter(m => m.time >= from);
    const poll = url.searchParams.get('poll') === '1';
    const raw = part === 'raw';
    response.setHeader('Content-Type', raw ? 'text/plain; charset=utf-8' : 'application/x-ndjson; charset=utf-8');
    if (!poll) response.write(JSON.stringify({ id: 'open', time: 0, event: 'open', topic }) + '\n');
    for (const m of old) response.write((raw ? m.message.replaceAll('\n', ' ') : JSON.stringify(m)) + '\n');
    if (poll) { ntfy.polls++; return response.end(); }
    const l = { topic, response };
    listeners.add(l);
    response.on('close', () => listeners.delete(l));
  });
  ntfy.url = await listen(server);
  ntfy.dropConnections = () => { for (const l of listeners) l.response.destroy(); };
  ntfy.close = () => { server.closeAllConnections(); server.close(); };
  return ntfy;
}

/** Like api.day.app on 29 December 2026. `url` is the address of one phone. */
export async function fakeBark() {
  const key = 'yhzD8EsVZ5vuJCxz2mN4aB';
  const bark = { pushes: [], knows: true, onPush: () => {} };
  const server = createServer(async (request, response) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    const reply = (code, message) => response.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code, message, timestamp: 0 }));
    if (request.method !== 'POST' || request.url !== `/${key}` || !bark.knows) return reply(400, `failed to get device token: failed to get [${request.url.slice(1)}] device token from database`);
    bark.pushes.push(JSON.parse(text));
    reply(200, 'success');
    bark.onPush();
  });
  bark.url = `${await listen(server)}/${key}`;
  bark.close = () => { server.closeAllConnections(); server.close(); };
  return bark;
}

/** Does what packs/shortwire.py makes the phone do. `commands` says what each command answers. */
export function fakePhone(line, commands) {
  const setup = JSON.parse(line);
  const headers = { 'X-Shortwire-Key': setup.relay_key ?? '' };
  const seen = new Set();
  const phone = { ran: [], refused: [] };
  const post = ({ id, ...answer }) => {
    const reply = { id, body: JSON.stringify(answer) };
    return fetch(setup.answers, { method: 'POST', headers, body: JSON.stringify({ v: 1, ...reply, sig: signReply(setup.key, reply) }) });
  };
  /** After the setup line is in: what `_tell_the_computer` does. */
  phone.connect = () => post({ id: 'connected', ok: true, answer: { wake: setup.wake } });
  phone.wake = async () => {
    const response = await fetch(setup.jobs, { headers });
    // Shortcuts reads text only when it is called text; anything else is a file to it.
    if (!response.headers.get('content-type').startsWith('text/plain')) return;
    const page = await response.text();
    for (const text of page.split('\n')) {
      if (!text) continue;
      const job = JSON.parse(text);
      if (seen.has(job.id)) continue;
      seen.add(job.id);
      if (sign(setup.key, job) !== job.sig) {
        phone.refused.push(job);
        await post({ id: job.id, ok: false, error: 'Wrong signature' });
        continue;
      }
      const { command, ...args } = JSON.parse(job.args);
      phone.ran.push({ shortcut: job.run, command, args });
      await post({ id: job.id, ...(await commands[command](args)) });
    }
  };
  return phone;
}
