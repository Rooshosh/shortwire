#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Catalog, usage } from './catalog.js';
import { Channel } from './channel.js';
import { doctor } from './doctor.js';
import { serveMcp } from './mcp.js';
import { justHeard, Phone } from './phone.js';
import { forTerminal, qr } from './qr.js';
import { relay } from './relay.js';
import { barkAddress, loadSettings, newSettings, phonePage, saveSettings, settingsFile, setupLine, type Settings } from './settings.js';
import { version } from './version.js';

const HELP = `Let an agent use your iPhone.

  shortwire setup                 make a key and show what to do on the phone
  shortwire doctor                find out which step does not work
  shortwire list [WORDS]          what it can do
  shortwire run COMMAND a=b ...   do it, and print the answer
  shortwire mcp                   the MCP server, for an agent
  shortwire serve                 keep jobs and answers on this computer instead of on ntfy

setup   --ntfy URL     your own ntfy server to keep jobs and answers (default https://ntfy.sh)
        --token TOKEN  its access token
        --relay URL    the address of "shortwire serve", as the phone reaches it (back to ntfy: --new --ntfy URL)
        --only A,B     the phone runs only these commands, whatever it is sent ("all": every one)
        --bark ADDRESS what the Bark app on the phone copies; only needed if the phone could not send it
        --new          replace the key you have, and keep the rest; the phone then needs the new line
run     --timeout N    seconds to wait (default 40)
        --json         print the answer as JSON
serve   --port N       (default 8787)   --host ADDRESS (default 127.0.0.1)
`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ntfy: { type: 'string' },
    token: { type: 'string' },
    relay: { type: 'string' },
    only: { type: 'string' },
    bark: { type: 'string' },
    new: { type: 'boolean' },
    timeout: { type: 'string', default: '40' },
    json: { type: 'boolean' },
    port: { type: 'string', default: '8787' },
    host: { type: 'string', default: '127.0.0.1' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean' },
  },
});
const [task, ...rest] = positionals;

const note = () => `${settingsFile()}.answered`;

async function phone(catalog: Catalog): Promise<Phone> {
  const settings = await loadSettings();
  return new Phone(new Channel(settings), catalog, settings.key, undefined, note());
}

/** New keys. The servers and the allowed commands stay as they were, unless others are named: a new key must not open more than the old one. */
function renewed(before?: Settings): Settings {
  const elsewhere = flags.ntfy !== undefined || flags.relay !== undefined;
  const { ntfy = 'https://ntfy.sh', ntfyToken, relay } = elsewhere ? { ntfy: flags.ntfy } : (before ?? {});
  return { ...newSettings(ntfy, flags.token ?? ntfyToken, flags.relay ?? relay), ...(before?.only && { only: before.only }) };
}

async function setup(): Promise<void> {
  const there = existsSync(settingsFile());
  const before = there ? await loadSettings().catch(() => undefined) : undefined;
  if (there && !flags.new && (flags.ntfy || flags.relay || flags.token)) {
    throw new Error('shortwire is set up already. To change servers, add --new. The phone then needs the new line.');
  }
  const settings = there && !flags.new ? await loadSettings() : renewed(before);
  if (flags.only !== undefined) {
    const catalog = await Catalog.load();
    const names = flags.only.split(/[\s,]+/).filter(Boolean);
    if (!names.length) throw new Error('--only needs the names of commands, or "all".');
    settings.only = names.join(' ') === 'all' ? undefined : names.map(name => catalog.find(name).name).join(' ');
  }
  if (flags.bark !== undefined) {
    settings.wake = barkAddress(flags.bark);
    settings.wakeAt = Math.floor(Date.now() / 1000);
    if (!settings.wake) throw new Error('That is not an address from Bark. It looks like https://api.day.app/ and then letters and numbers. In Bark, press Copy.');
  }
  await saveSettings(settings); // only now, when nothing that was asked for is wrong
  const page = phonePage(settings);
  const seen = process.stdout.isTTY;
  const code = seen && picture(page);
  if (code) {
    console.log(`\nPoint the camera of your iPhone or iPad (iOS 27 or later) at this. It opens a page with the steps:\n\n${code}\n`);
    console.log(`It holds a key to your phone, so keep it to yourself. No camera? Open this there:\n\n${page}\n`);
  } else {
    console.log(`\nOpen this on the iPhone or iPad (iOS 27 or later). It holds a key to your phone, so keep it to yourself:\n\n${page}\n`);
  }
  const wake = settings.wake ?? before?.wake;
  if (wake) {
    console.log(`A phone that is set up already needs only this new line. Press the play button on Shortwire in the Shortcuts app there, choose "Paste a new setup line", and paste:

   ${setupLine({ ...settings, wake })}
`);
  }
  if (!settings.relay) {
    console.log(`Whoever runs ${new URL(settings.ntfy).host} can read what your agent asks and what the phone answers.\nTo keep that on your own computer, see: shortwire serve\n`);
  }
  if (settings.wake || !seen) return void console.log('When the steps on the phone are done: shortwire doctor');
  console.log('Waiting for the phone. You can stop this with Ctrl-C and run "shortwire doctor" later.');
  if (!(await new Channel(settings).connect(1800))) throw new Error('Nothing came from the phone in half an hour. Run "shortwire doctor" when the steps are done.');
  console.log('The phone is connected. Now a first command:\n');
  justHeard(note());
  if (!(await doctor(settings, await Catalog.load(), undefined, undefined, note()))) process.exitCode = 1;
}

/** A very long list of allowed commands does not fit in a code. The link does the same. */
function picture(page: string): string | undefined {
  try {
    return forTerminal(qr(page));
  } catch {
    return undefined;
  }
}

async function list(): Promise<void> {
  const found = (await Catalog.load()).search(rest.join(' '));
  if (!found.length) throw new Error('No command matches that.');
  for (const c of found) console.log(`${c.kind === 'change' ? '!' : ' '} ${usage(c)}\n    ${c.does}`);
  console.log('\n! changes something on the phone');
}

async function run(): Promise<void> {
  const [name, ...pairs] = rest;
  if (!name) throw new Error('Which command? See: shortwire list');
  const given: Record<string, string> = {};
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    if (at < 1) throw new Error(`Write arguments as name=value. "${pair}" is not.`);
    given[pair.slice(0, at)] = pair.slice(at + 1);
  }
  const answer = await (await phone(await Catalog.load())).run(name, given, { timeout: number('timeout', 1, 600) });
  console.log(flags.json || typeof answer !== 'string' ? JSON.stringify(answer ?? null, null, flags.json ? 0 : 2) : answer);
}

async function serve(): Promise<void> {
  const settings = await loadSettings();
  if (!settings.relayKey) throw new Error('Choose this at setup: shortwire setup --new --relay https://the-address-your-phone-reaches');
  const port = number('port', 1, 65535);
  const server = relay(async () => (await loadSettings().catch(() => undefined))?.relayKey ?? '');
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(port, flags.host, resolve));
  console.log(`Waiting on http://${flags.host}:${port}. The phone reaches it at ${settings.relay}.`);
}

function number(flag: 'timeout' | 'port', least: number, most: number): number {
  const value = Number(flags[flag]);
  if (!(value >= least && value <= most)) throw new Error(`--${flag} takes a number from ${least} to ${most}.`);
  return value;
}

const tasks: Record<string, () => Promise<unknown>> = {
  setup,
  list,
  run,
  serve,
  doctor: async () => {
    if (!(await doctor(await loadSettings(), await Catalog.load(), undefined, undefined, note()))) process.exitCode = 1;
  },
  mcp: async () => {
    const catalog = await Catalog.load();
    // The settings are read for every command, so that a new key counts without starting the client again.
    await serveMcp({ run: async (...command) => (await phone(catalog)).run(...command) }, catalog);
  },
};

try {
  if (flags.version) console.log(version);
  else if (flags.help || !task) console.log(HELP);
  else if (Object.hasOwn(tasks, task)) await tasks[task]();
  else throw new Error(`There is no "${task}". See: shortwire --help`);
} catch (error) {
  console.error(`shortwire: ${(error as Error).message}`);
  process.exitCode = 1;
}
