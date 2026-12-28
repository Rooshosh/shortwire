/** Carries messages between the computer and the phone. ntfy and `shortwire serve` speak the same few words of HTTP. */
import { setTimeout as sleep } from 'node:timers/promises';
import type { Job } from './job.js';
import type { Settings } from './settings.js';

const NTFY_LIMIT = 4096; // bytes; ntfy turns longer messages into files, which the phone does not look for
const ANSWER_LIMIT = 1_000_000;

export class Channel {
  private readonly at: string;
  private readonly headers: Record<string, string>;
  private readonly ntfyHeaders: Record<string, string>;

  constructor(private readonly settings: Settings) {
    this.at = settings.relay ? `${settings.relay}/` : `${settings.ntfy}/${settings.topic}-`;
    this.ntfyHeaders = settings.ntfyToken ? { Authorization: `Bearer ${settings.ntfyToken}` } : {};
    this.headers = settings.relay ? { 'X-Shortwire-Key': settings.relayKey ?? '' } : this.ntfyHeaders;
  }

  async send(job: Job, signal: AbortSignal): Promise<void> {
    const text = JSON.stringify(job);
    if (!this.settings.relay && Buffer.byteLength(text) > NTFY_LIMIT) {
      throw new Error('This is too long to send through ntfy, which takes about 4,000 characters. With a relay of your own there is room: see "shortwire serve".');
    }
    // Without this ntfy counts it as a notification for iPhones, of which it sends only a few an hour.
    const headers = this.settings.relay ? this.headers : { ...this.headers, Firebase: 'no' };
    await post(`${this.at}jobs`, text, headers, signal);
  }

  /**
   * The notification that starts the Shortcut. It never says what the job is, since it stays on the lock screen.
   * With low priority iOS shows no banner and still starts the Shortcut; with the same sequence id each one replaces the last.
   */
  async wake(signal: AbortSignal): Promise<void> {
    const headers = { ...this.ntfyHeaders, Title: 'shortwire', Priority: 'low', 'Sequence-ID': 'wake' };
    await post(`${this.settings.ntfy}/${this.settings.topic}`, 'Your agent is using this phone.', headers, signal);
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
    const message = `${where} takes no more messages from here for now: ${why}. ntfy.sh allows 250 a day, and a command takes two or three.`;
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
