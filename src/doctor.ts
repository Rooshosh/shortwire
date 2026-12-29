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

  const { relay, relayKey = '', ntfy } = settings; // with a relay of your own, ntfy has no part in it
  const server = relay
    ? await step(`${relay} can be reached`, () => reach(`${relay}/jobs/json?poll=1`, { 'X-Shortwire-Key': relayKey }))
    : await step(`${ntfy} can be reached`, () => reach(`${ntfy}/v1/health`));
  if (!server) return false;

  const connected = settings.wake || (await step('the phone has been connected', async () => {
    if (!(await new Channel(settings).connect(5))) throw new Error('not yet. Run "shortwire setup" and follow the page it opens on the phone.');
  }));
  if (!connected) return false;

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
1. Did Bark get a notification called "shortwire"? It makes no sound: look in Notification Center. If not, Bark needs permission to notify, in Settings.
2. In Shortcuts, open "Shortwire". Is the automation at the top enabled? It arrives switched off.
3. Is there a question from Shortcuts on the screen? Allow it, and run "shortwire doctor" again.
4. Run "shortwire doctor" again, press the play button on "Shortwire" right away and choose "Look for commands now".
   If that works, only the notification or the automation is wrong.
5. If it says that the keys differ: delete "Shortwire" on the phone, add it again and connect it, all from the page of "shortwire setup".`;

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
