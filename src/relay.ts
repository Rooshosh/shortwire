/**
 * `shortwire serve`: keeps jobs and answers on your own computer instead of on an ntfy server.
 *
 * It does the small part of ntfy that shortwire needs, for two topics, `jobs` and `answers`. Nothing is written to disk.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

const KEEP = 60 * 60; // seconds; the phone may be connected a while before anybody asks
const MOST = 500; // messages in a topic
const LONGEST = 1_000_000; // bytes

interface Message {
  id: string;
  time: number;
  event: 'message';
  message: string;
}

class Topic {
  private messages: Message[] = [];
  private readonly listeners = new Set<(m: Message) => void>();

  add(text: string): Message {
    const time = Math.floor(Date.now() / 1000);
    const message: Message = { id: randomBytes(9).toString('base64url'), time, event: 'message', message: text };
    this.messages = [...this.messages.filter(m => m.time > time - KEEP), message].slice(-MOST);
    for (const tell of this.listeners) tell(message);
    return message;
  }

  /** `since` as in ntfy: the id of a message, seconds since 1970, or a time such as 2m. */
  after(since: string | null): Message[] {
    const kept = this.messages.filter(m => m.time > Date.now() / 1000 - KEEP);
    if (!since) return [];
    const at = kept.findIndex(m => m.id === since);
    if (at >= 0) return kept.slice(at + 1);
    const ago = since.match(/^(\d+)([sm])$/);
    const from = ago ? Date.now() / 1000 - Number(ago[1]) * (ago[2] === 'm' ? 60 : 1) : /^\d+$/.test(since) ? Number(since) : 0;
    return kept.filter(m => m.time >= from);
  }

  listen(tell: (m: Message) => void): () => void {
    this.listeners.add(tell);
    return () => this.listeners.delete(tell);
  }
}

/** `key` is asked for with every request, so that a new one counts at once and the old one no more. */
export function relay(key: () => string | Promise<string>): Server {
  const topics: Record<string, Topic> = { jobs: new Topic(), answers: new Topic() };

  return createServer(async (request, response) => {
    const given = Buffer.from(String(request.headers['x-shortwire-key'] ?? ''));
    const wanted = Buffer.from(await key());
    if (!wanted.length || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return reply(response, 401, { error: 'wrong key' });

    const url = new URL(request.url ?? '/', 'http://relay');
    const [, name, part] = url.pathname.split('/');
    const topic = Object.hasOwn(topics, name) ? topics[name] : undefined;
    if (topic && request.method === 'POST' && part === undefined) {
      const text = await read(request);
      return text === undefined ? reply(response, 413, { error: 'too long' }) : reply(response, 200, topic.add(text));
    }
    if (topic && request.method === 'GET' && (part === 'json' || part === 'raw')) {
      // The phone asks for /raw: Shortcuts takes x-ndjson for a file, and gives its name instead of the text.
      const type = part === 'raw' ? 'text/plain; charset=utf-8' : 'application/x-ndjson';
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      const write = (m: Message) => response.write((part === 'raw' ? m.message.replaceAll('\n', ' ') : JSON.stringify(m)) + '\n');
      topic.after(url.searchParams.get('since')).forEach(write);
      if (url.searchParams.get('poll') === '1') return response.end();
      response.flushHeaders();
      const stop = topic.listen(write);
      const pulse = setInterval(() => response.write('\n'), 30_000); // so that nothing in between closes a quiet connection
      response.on('close', () => {
        stop();
        clearInterval(pulse);
      });
      return;
    }
    reply(response, 404, { error: 'nothing here' });
  });
}

function reply(response: ServerResponse, status: number, body: object): void {
  response.writeHead(status, { 'Content-Type': 'application/json', ...(status === 413 && { Connection: 'close' }) });
  response.end(JSON.stringify(body));
}

async function read(request: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > LONGEST) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
