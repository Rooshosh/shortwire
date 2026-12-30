/** The two messages, a job and its answer. DESIGN.md describes them. */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

export interface Job {
  v: 1;
  id: string;
  /** When it was made, in seconds. The phone refuses old jobs, so a copy of one is worth nothing. */
  t: number;
  /** The Shortcut to run. */
  run: string;
  /** JSON as text, because the signature is over the exact characters. */
  args: string;
  sig: string;
}

/** An answer as it travels. */
export interface Reply {
  id: string;
  /** JSON as text, for the same reason. */
  body: string;
  sig: string;
}

export interface Answer {
  ok: boolean;
  answer?: unknown;
  error?: string;
}

export function sign(key: string, job: Omit<Job, 'v' | 'sig'>): string {
  return seal(key, [job.id, job.t, job.run, job.args]);
}

export function signReply(key: string, reply: Omit<Reply, 'sig'>): string {
  return seal(key, [reply.id, 'answer', reply.body]);
}

function seal(key: string, parts: (string | number)[]): string {
  return createHash('sha256').update([key, ...parts, key].join('\n')).digest('hex');
}

export function makeJob(key: string, run: string, args: object, now = Date.now(), id: string = randomUUID()): Job {
  const job = { id, t: Math.floor(now / 1000), run, args: JSON.stringify(args) };
  return { v: 1, ...job, sig: sign(key, job) };
}

/** The answer to a job in a message, "forged" if the signature is wrong, or undefined if it is something else. */
export function readAnswer(key: string, id: string, text: string): Answer | 'forged' | undefined {
  try {
    const reply = JSON.parse(text);
    if (reply?.id !== id) return undefined;
    if (typeof reply.body !== 'string' || !same(reply.sig, signReply(key, reply))) return 'forged';
    const answer = JSON.parse(reply.body);
    return typeof answer?.ok === 'boolean' ? answer : undefined;
  } catch {
    return undefined;
  }
}

function same(given: unknown, wanted: string): boolean {
  const a = Buffer.from(String(given).toLowerCase());
  const b = Buffer.from(wanted);
  return a.length === b.length && timingSafeEqual(a, b);
}
