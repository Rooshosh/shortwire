/** Runs one command on the phone and waits for its answer. */
import { statSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { check, type Catalog } from './catalog.js';
import type { Channel } from './channel.js';
import { makeJob, readAnswer, type Answer } from './job.js';

/** After an answer the phone looks for more for about 45 seconds (LOOKS in packs/shortwire.py), and needs no new notification. */
const STILL_LISTENING = 30_000;

export interface Options {
  /** Seconds to wait for the answer. */
  timeout?: number;
  signal?: AbortSignal;
}

export class NoAnswer extends Error {
  constructor(seconds: number, forged: boolean) {
    super(
      forged
        ? 'An answer came, but not with the right signature, so it was not used. The phone and this computer probably have different keys: ' +
            'run "shortwire setup", press the play button on Shortwire on the phone and paste the line again.'
        : `The phone did not answer within ${seconds} seconds. The command may have run, or may still run within two minutes, so look before you repeat a change. ` +
            'If this was the first try, run "shortwire doctor". Otherwise check that the phone is online, and look for a question from Shortcuts on its screen.',
    );
  }
}

export class Phone {
  private lastAnswer = 0;
  private readonly forged = new Set<string>();

  constructor(
    private readonly channel: Channel,
    private readonly catalog: Catalog,
    private readonly key: string,
    /** When to notify the phone, in ms. One can be lost, or come while iOS holds the automation back. */
    private readonly wakes = { asleep: [0, 13_000, 26_000], awake: [10_000, 20_000] }, // asleep, a phone answers after about ten seconds; awake, it looks at least every nine
    /** A file whose time says when the phone last answered, because every `shortwire run` is a process of its own. */
    private readonly note?: string,
  ) {
    try {
      if (note) this.lastAnswer = statSync(note).mtimeMs;
    } catch {
      // it has never answered
    }
  }

  private answered(): void {
    this.lastAnswer = Date.now();
    try {
      if (this.note) writeFileSync(this.note, '', { mode: 0o600 });
    } catch {
      // costs a notification next time, nothing more
    }
  }

  async run(name: string, given: Record<string, unknown>, { timeout = 40, signal }: Options = {}): Promise<unknown> {
    const command = this.catalog.find(name);
    const job = makeJob(this.key, this.catalog.shortcut, { command: name, ...check(command, given) });

    const done = new AbortController();
    const late = AbortSignal.timeout(timeout * 1000);
    const stop = AbortSignal.any([done.signal, late, ...(signal ? [signal] : [])]);
    try {
      const answer = this.wait(job.id, job.t, stop);
      answer.catch(() => {}); // if sending fails first, that is the error to show
      await this.channel.send(job, stop);
      const { ok, answer: result, error } = await Promise.race([answer, this.wake(stop)]);
      this.answered();
      if (!ok) throw new Error(error || 'The phone could not do it, and did not say why.');
      return result;
    } catch (error) {
      signal?.throwIfAborted();
      throw late.aborted && !this.isOurs(error) ? new NoAnswer(timeout, this.forged.has(job.id)) : error;
    } finally {
      done.abort();
      this.forged.delete(job.id);
    }
  }

  /** A failure with a message of its own, not the timer going off. */
  private isOurs(error: unknown): boolean {
    return error instanceof Error && error.name === 'Error';
  }

  private async wait(id: string, since: number, stop: AbortSignal): Promise<Answer> {
    for await (const text of this.channel.answers(since, stop)) {
      const answer = readAnswer(this.key, id, text);
      if (answer === 'forged') this.forged.add(id);
      else if (answer) return answer;
    }
    throw stop.reason;
  }

  private async wake(stop: AbortSignal): Promise<never> {
    const started = Date.now();
    const awake = started - this.lastAnswer < STILL_LISTENING;
    for (const at of awake ? this.wakes.awake : this.wakes.asleep) {
      await sleep(Math.max(0, started + at - Date.now()), undefined, { signal: stop });
      await this.channel.wake(stop);
    }
    return new Promise((_, reject) => stop.addEventListener('abort', () => reject(stop.reason), { once: true }));
  }
}
