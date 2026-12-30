/**
 * Changes that got no answer. Whoever asks for the same one again soon gets the same job, not a new one: the phone runs a job once,
 * whatever comes, and an answer that was only late is still there to be read. Kept in a file, because every `shortwire run` is a process of its own.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Job } from './job.js';

/** In seconds. Later than this, the same words are more likely a new wish. */
const SOON = 600;

export type Unanswered = Pick<Job, 'id' | 't'>;

export class UnansweredChanges {
  private readonly memory = new Map<string, Unanswered>();

  constructor(private readonly file?: string) {}

  /** Can be had once: if it gets no answer again, the next one is a new job. */
  take(args: string): Unanswered | undefined {
    const all = this.read();
    const found = all.get(name(args));
    if (found && all.delete(name(args))) this.write(all);
    return found;
  }

  keep(args: string, { id, t }: Unanswered): void {
    this.write(this.read().set(name(args), { id, t }));
  }

  private read(): Map<string, Unanswered> {
    let all = this.memory;
    try {
      if (this.file) all = new Map(Object.entries(JSON.parse(readFileSync(this.file, 'utf8'))));
    } catch {
      all = new Map(); // there are none, or the file is broken
    }
    const now = Date.now() / 1000;
    return new Map([...all].filter(([, job]) => now - job.t < SOON));
  }

  private write(all: Map<string, Unanswered>): void {
    this.memory.clear();
    for (const [key, job] of all) this.memory.set(key, job);
    try {
      if (this.file) writeFileSync(this.file, JSON.stringify(Object.fromEntries(all)), { mode: 0o600 });
    } catch {
      // then a repeat is a new job, as it was before
    }
  }
}

/** Not the words themselves: what somebody wants to be reminded of has no business in a file. */
const name = (args: string) => createHash('sha256').update(args).digest('hex');
