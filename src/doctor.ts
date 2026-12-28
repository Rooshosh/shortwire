/** Goes through the chain from here to the phone, one link at a time, and stops at the first that fails. */
import type { Catalog } from './catalog.js';
import { Channel } from './channel.js';
import { NoAnswer, Phone } from './phone.js';
import type { Settings } from './settings.js';

export async function doctor(settings: Settings, catalog: Catalog, say: (line: string) => void = console.log, timeout = 40): Promise<boolean> {
  const step = async (name: string, work: () => Promise<string | void>): Promise<boolean> => {
    try {
      const more = await work();
      say(`ok      ${name}${more ? `: ${more}` : ''}`);
      return true;
    } catch (error) {
      say(`failed  ${name}: ${(error as Error).message}`);
      return false;
    }
  };

  if (!(await step(`${settings.ntfy} can be reached`, () => reach(`${settings.ntfy}/v1/health`)))) return false;
  if (settings.relay) {
    const headers = { 'X-Shortwire-Key': settings.relayKey ?? '' };
    if (!(await step(`${settings.relay} can be reached`, () => reach(`${settings.relay}/jobs/json?poll=1`, headers)))) return false;
  }

  const harmless = catalog.commands.find(c => c.kind === 'read' && !c.args.some(a => a.required));
  if (!harmless) throw new Error('The catalog has no command to test with.');
  const phone = new Phone(new Channel(settings), catalog, settings.key);
  const answered = await step(`the phone answers "${harmless.name}"`, async () => {
    try {
      return JSON.stringify(await phone.run(harmless.name, {}, { timeout }));
    } catch (error) {
      throw error instanceof NoAnswer ? new Error('no answer') : error;
    }
  });
  if (!answered) say(CHECKS);
  return answered;
}

const CHECKS = `
Look at the phone, in this order:
1. Did a notification called "shortwire" arrive? If not: ntfy needs permission to notify, and must subscribe to the topic that "shortwire setup" shows.
2. In Shortcuts, open "Shortwire" for editing. Is its automation switched on? It arrives switched off.
3. Run "shortwire doctor" again, press the play button on "Shortwire" right away and choose "Look for commands now". If iOS asks for permission, allow it.
4. If it says that the keys differ: run "shortwire setup" and paste that line into "Shortwire".`;

async function reach(url: string, headers?: Record<string, string>): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new Error('no connection');
  }
  if (response.status === 401) throw new Error('it has a different key; is it running with these settings?');
  if (!response.ok) throw new Error(`it answered ${response.status}`);
}
