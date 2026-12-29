/** Carries messages between the computer and the phone. ntfy and `shortwire serve` speak the same few words of HTTP. */
import { setTimeout as sleep } from 'node:timers/promises';
import { readAnswer, type Job } from './job.js';
import { barkAddress, saveWake, type Settings } from './settings.js';

const NTFY_LIMIT = 4096; // bytes; ntfy turns longer messages into files, which the phone does not look for
const ANSWER_LIMIT = 1_000_000;
const KEPT = 12 * 3600; // seconds that ntfy.sh keeps a message
const NOT_CONNECTED = 'The phone is not connected yet. Run "shortwire setup" and follow the page it opens there.';

export class Channel {
  private readonly at: string;
  private readonly headers: Record<string, string>;

  constructor(private readonly settings: Settings) {
    this.at = settings.relay ? `${settings.relay}/` : `${settings.ntfy}/${settings.topic}-`;
    this.headers = settings.relay
      ? { 'X-Shortwire-Key': settings.relayKey ?? '' }
      : settings.ntfyToken ? { Authorization: `Bearer ${settings.ntfyToken}` } : {};
  }

  async send(job: Job, signal: AbortSignal): Promise<void> {
    const text = JSON.stringify(job);
    if (!this.settings.relay && Buffer.byteLength(text) > NTFY_LIMIT) {
      throw new Error('This is too long to send through ntfy, which takes about 4,000 characters. With a relay of your own there is room: see "shortwire serve".');
    }
    // Nobody subscribes to this with the ntfy app, so ntfy need not pass it on to phones.
    const headers = this.settings.relay ? this.headers : { ...this.headers, Firebase: 'no' };
    await post(`${this.at}jobs`, text, headers, signal);
  }

  /**
   * The notification that starts the Shortcut. It never says what the job is, since it passes Bark's server and stays on the lock screen.
   * Passive: iOS shows no banner and still starts the Shortcut. With the same id each one replaces the last.
   */
  async wake(signal: AbortSignal): Promise<void> {
    await this.ready(signal);
    try {
      await this.push(signal);
    } catch (error) {
      // Bark has a new address after it was installed again. If the phone was connected again since, it has said which.
      if (signal.aborted || !(await this.refresh(signal))) throw error;
      await this.push(signal);
    }
  }

  /** Before anything is sent: is it known how to wake the phone? */
  async ready(signal?: AbortSignal): Promise<void> {
    if (!this.settings.wake && !(await this.connect(5, signal))) throw new Error(NOT_CONNECTED);
  }

  private async push(signal: AbortSignal): Promise<void> {
    const wake = this.settings.wake!;
    const push = { title: 'shortwire', body: 'Your agent is using this device.', level: 'passive', id: 'shortwire', group: 'shortwire', isArchive: '0' };
    let response: Response;
    try {
      response = await fetch(wake, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(push), signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error(`Cannot reach ${new URL(wake).host}, which wakes the phone. Is this computer online?`);
    }
    const text = await response.text();
    if (response.ok) return;
    if (/device token/i.test(text)) throw new Error('Bark does not know this phone any more. Open the Bark app there, copy its address, and run: shortwire setup --bark ADDRESS');
    throw new Error(`${new URL(wake).host}, which wakes the phone, answered ${response.status}: ${text.slice(0, 200)}`);
  }

  /**
   * Hears from the phone, once, how to wake it. Bark makes that address on the phone, so only the phone can tell. Shortwire sends it when it
   * is connected, signed like an answer, with "connected" for an id. True when it is known and saved.
   */
  async connect(seconds: number, signal?: AbortSignal): Promise<boolean> {
    let found: string | undefined;
    const enough = new AbortController();
    const timer = setTimeout(() => enough.abort(), seconds * 1000);
    const stop = AbortSignal.any([enough.signal, ...(signal ? [signal] : [])]);
    try {
      for await (const text of this.answers(Math.floor(Date.now() / 1000) - KEPT, stop)) {
        const wake = this.address(text);
        if (!wake) continue;
        // What is kept comes all at once and the newest last, so the first one may be of a phone from before.
        if (!found) setTimeout(() => enough.abort(), 300);
        found = wake;
      }
    } catch (error) {
      signal?.throwIfAborted();
      if (!stop.aborted) throw error;
    } finally {
      clearTimeout(timer);
    }
    if (found) await saveWake(this.settings, found);
    return Boolean(found);
  }

  /** Looks once whether the phone was connected again since, for example with a new Bark. True when it has another address now. */
  async refresh(signal: AbortSignal = AbortSignal.timeout(10_000)): Promise<boolean> {
    const since = Math.max(Math.floor(Date.now() / 1000) - KEPT, this.settings.wakeAt ?? 0);
    const response = await fetch(`${this.at}answers/json?poll=1&since=${since}`, { headers: this.headers, signal });
    if (!response.ok || !response.body) throw await refusal(response);
    let found: string | undefined;
    for await (const event of lines(response.body)) if (event.event === 'message') found = this.address(event.message ?? '') ?? found;
    if (!found || found === this.settings.wake) return false;
    await saveWake(this.settings, found);
    return true;
  }

  private address(text: string): string | undefined {
    const answer = readAnswer(this.settings.key, 'connected', text);
    return answer && answer !== 'forged' ? barkAddress(String((answer.answer as { wake?: unknown })?.wake ?? '')) : undefined;
  }

  /** Every answer since a moment, and then each new one as it comes, over one open connection. */
  async *answers(since: number, signal: AbortSignal): AsyncGenerator<string> {
    let from = String(since);
    while (!signal.aborted) {
      try {
        const response = await fetch(`${this.at}answers/json?since=${from}`, { headers: this.headers, signal });
        if (!response.ok || !response.body) throw await refusal(response);
        for await (const event of lines(response.body)) {
          from = event.id;
          if (event.event === 'message') yield await this.text(event, signal);
        }
      } catch (error) {
        if (signal.aborted || error instanceof Refused) throw error;
      }
      await sleep(1000, undefined, { signal }); // the connection broke: pick up after the last message
    }
  }

  private async text(event: Event, signal: AbortSignal): Promise<string> {
    if (!event.attachment) return event.message ?? '';
    // ntfy keeps a long answer as a file. Only ever fetched from the server it was sent to.
    if (new URL(event.attachment.url).origin !== new URL(this.at).origin) return '';
    if ((event.attachment.size ?? 0) > ANSWER_LIMIT) return '';
    const response = await fetch(event.attachment.url, { headers: this.headers, signal });
    return response.ok ? response.text() : '';
  }
}

interface Event {
  id: string;
  event: string;
  message?: string;
  attachment?: { url: string; size?: number };
}

/** The server said no. Asking again would not help. */
export class Refused extends Error {
  constructor(message: string, readonly passes = false) {
    super(message);
  }
}

async function refusal(response: Response): Promise<Refused> {
  const text = await response.text();
  let why = text.slice(0, 200);
  try {
    why = JSON.parse(text).error ?? why;
  } catch {
    // not JSON; the text will do
  }
  const where = new URL(response.url).host;
  if (response.status === 401 || response.status === 403) return new Refused(`${where} does not accept the key or token.`);
  if (response.status === 429) {
    const message = `${where} takes no more messages from here for now: ${why}. ntfy.sh allows 250 a day, and a command takes two.`;
    return new Refused(message, !/daily|quota/i.test(why));
  }
  return new Refused(`${where} answered ${response.status}: ${why}`);
}

async function post(url: string, body: string, headers: Record<string, string>, signal: AbortSignal): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, { method: 'POST', body, headers, signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error(`Cannot reach ${new URL(url).host}. Is this computer online?`);
    }
    if (response.ok) return void (await response.arrayBuffer());
    const no = await refusal(response);
    if (!no.passes || attempt === 3) throw no;
    await sleep(5000, undefined, { signal }); // ntfy lets one more through every five seconds
  }
}

async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<Event> {
  let rest = '';
  const decoder = new TextDecoder();
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    rest += decoder.decode(chunk, { stream: true });
    const whole = rest.split('\n');
    rest = whole.pop() ?? '';
    for (const line of whole) if (line.trim()) yield JSON.parse(line) as Event;
  }
}
