/** Runs one command on the phone and waits for its answer. */
import { statSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { check, type Catalog } from './catalog.js';
import type { Channel } from './channel.js';
import { makeJob, readAnswer, type Answer } from './job.js';
import { UnansweredChanges } from './unanswered.js';

/** After an answer the phone looks for more for about 45 seconds (LOOKS in packs/shortwire.py), and needs no new notification. */
const STILL_LISTENING = 30_000;
/** For an answer that is there already, before a job is sent again. */
const FIRST_LOOK = 1500;

/** When the phone last answered, in ms. It is the time of a file, because every `shortwire run` is a process of its own. */
export function lastHeard(note?: string): number {
  try {
    return note ? statSync(note).mtimeMs : 0;
  } catch {
    return 0; // it has never answered
  }
}

export function justHeard(note?: string): void {
  try {
    if (note) writeFileSync(note, '', { mode: 0o600 });
  } catch {
    // costs a notification next time, nothing more
  }
}

export interface Options {
  /** Seconds to wait for the answer. */
  timeout?: number;
  signal?: AbortSignal;
}

export class NoAnswer extends Error {
  constructor(seconds: number, forged: boolean, repeated = false) {
    super(
      forged
        ? 'An answer came, but not with the right signature, so it was not used. The phone and this computer probably have different keys: ' +
            'run "shortwire setup", press the play button on Shortwire on the phone and paste the line again.'
        : repeated
          ? `The phone did not answer within ${seconds} seconds, for the second time. It was the same job as before, so it ran once at most. The phone may have begun it and failed. ` +
            'Look whether the change is there. If not, look for a question from Shortcuts on the screen, and repeat it: then it is sent as a new job.'
          : `The phone did not answer within ${seconds} seconds. The command may have run, or may still run within two minutes, so look before you repeat a change. ` +
            'If this was the first try, run "shortwire doctor". Otherwise check that the phone is online, and look for a question from Shortcuts on its screen.',
    );
  }
}

export class Phone {
  private lastAnswer: number;
  private readonly forged = new Set<string>();
  private readonly unanswered: UnansweredChanges;

  constructor(
    private readonly channel: Channel,
    private readonly catalog: Catalog,
    private readonly key: string,
    /** When to notify the phone, in ms. One can be lost, or come while iOS holds the automation back. */
    private readonly wakes = { asleep: [0, 13_000, 26_000], awake: [10_000, 20_000] }, // asleep, a phone answers after about ten seconds; awake, it looks at least every nine
    /** See lastHeard. */
    private readonly note?: string,
  ) {
    this.lastAnswer = lastHeard(note);
    this.unanswered = new UnansweredChanges(note && `${note}.not`);
  }

  async run(name: string, given: Record<string, unknown>, { timeout = 40, signal }: Options = {}): Promise<unknown> {
    const command = this.catalog.find(name);
    const args = { command: name, ...check(command, given) };
    const before = command.kind === 'change' ? this.unanswered.take(JSON.stringify(args)) : undefined;
    const job = makeJob(this.key, this.catalog.shortcut, args, undefined, before?.id);

    const done = new AbortController();
    // Not AbortSignal.timeout: inside AbortSignal.any, Node 20 can throw it away before it goes off.
    const late = new AbortController();
    const timer = setTimeout(() => late.abort(new DOMException('No answer in time', 'TimeoutError')), timeout * 1000);
    const stop = AbortSignal.any([done.signal, late.signal, ...(signal ? [signal] : [])]);
    let underway = false; // sent, and nothing heard yet
    let tried = false; // even if sending seems to fail, the job may have arrived
    let answered = false;
    try {
      await this.channel.ready(stop);
      const answer = this.wait(job.id, before?.t ?? job.t, stop);
      answer.catch(() => {}); // if sending fails first, that is the error to show
      if (before) {
        underway = true;
        const already = await Promise.race([answer, sleep(FIRST_LOOK, undefined, { signal: stop })]);
        if (already) {
          underway = false;
          answered = true;
          return this.result(already);
        }
      }
      tried = true;
      await this.channel.send(job, stop);
      underway = true;
      const heard = await Promise.race([answer, this.wake(stop)]);
      underway = false;
      answered = true;
      this.lastAnswer = Date.now();
      justHeard(this.note);
      return this.result(heard);
    } catch (error) {
      // After a second try without an answer it is let go: a job that failed on the phone would never run again.
      const triedTwice = before && tried && late.signal.aborted;
      if (command.kind === 'change' && !answered && (before || tried) && !triedTwice) this.unanswered.keep(job.args, before ?? job);
      signal?.throwIfAborted();
      if (!this.isOurs(error)) throw late.signal.aborted ? new NoAnswer(timeout, this.forged.has(job.id), Boolean(before)) : error;
      throw underway ? new Error(`${(error as Error).message}\nThe command was sent before that, and may still run within two minutes. Look before you repeat a change.`) : error;
    } finally {
      clearTimeout(timer);
      done.abort();
      this.forged.delete(job.id);
    }
  }

  private result({ ok, answer, error }: Answer): unknown {
    if (!ok) throw new Error(error || 'The phone could not do it, and did not say why.');
    return answer;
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
