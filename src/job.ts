/** The two messages, a job and its answer. DESIGN.md describes them. */
import { createHash, randomUUID } from 'node:crypto';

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

export interface Answer {
  id: string;
  ok: boolean;
  answer?: unknown;
  error?: string;
}

export function sign(key: string, job: Omit<Job, 'v' | 'sig'>): string {
  return createHash('sha256').update([key, job.id, job.t, job.run, job.args, key].join('\n')).digest('hex');
}

export function makeJob(key: string, run: string, args: object, now = Date.now()): Job {
  const job = { id: randomUUID(), t: Math.floor(now / 1000), run, args: JSON.stringify(args) };
  return { v: 1, ...job, sig: sign(key, job) };
}

/** The answer in a message, or undefined if it is not one. Anyone who knows the topic can write there. */
export function readAnswer(text: string): Answer | undefined {
  try {
    const a = JSON.parse(text);
    return typeof a?.id === 'string' && typeof a.ok === 'boolean' ? a : undefined;
  } catch {
    return undefined;
  }
}
