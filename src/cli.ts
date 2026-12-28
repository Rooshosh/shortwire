#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Catalog, usage } from './catalog.js';
import { Channel } from './channel.js';
import { doctor } from './doctor.js';
import { serveMcp } from './mcp.js';
import { Phone } from './phone.js';
import { forTerminal, qr } from './qr.js';
import { relay } from './relay.js';
import { loadSettings, newSettings, phonePage, saveSettings, settingsFile, setupLine } from './settings.js';
import { version } from './version.js';

const HELP = `Let an agent use your iPhone.

  shortwire setup                 make a key and show what to do on the phone
  shortwire doctor                find out which step does not work
  shortwire list [WORDS]          what it can do
  shortwire run COMMAND a=b ...   do it, and print the answer
  shortwire mcp                   the MCP server, for an agent
  shortwire serve                 keep jobs and answers on this computer instead of on ntfy

setup   --ntfy URL     your own ntfy server (default https://ntfy.sh)
        --token TOKEN  its access token
        --relay URL    the address of "shortwire serve", as the phone reaches it
        --only A,B     the phone runs only these commands, whatever it is sent ("all": every one)
        --new          replace the key you have; the phone then needs the new line
run     --timeout N    seconds to wait (default 40)
        --json         print the answer as JSON
serve   --port N       (default 8787)   --host ADDRESS (default 127.0.0.1)
`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ntfy: { type: 'string', default: 'https://ntfy.sh' },
    token: { type: 'string' },
    relay: { type: 'string' },
    only: { type: 'string' },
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

async function phone(catalog: Catalog): Promise<Phone> {
  const settings = await loadSettings();
  return new Phone(new Channel(settings), catalog, settings.key, undefined, `${settingsFile()}.answered`);
}

async function setup(): Promise<void> {
  if (!existsSync(settingsFile()) || flags.new) {
    await saveSettings(newSettings(flags.ntfy, flags.token, flags.relay));
  } else if (flags.relay || flags.token) {
    throw new Error('shortwire is set up already. To change servers, add --new. The phone then needs the new line.');
  }
  const settings = await loadSettings();
  if (flags.only !== undefined) {
    const catalog = await Catalog.load();
    const names = flags.only.split(/[\s,]+/).filter(Boolean);
    settings.only = names.join(' ') === 'all' ? undefined : names.map(name => catalog.find(name).name).join(' ');
    await saveSettings(settings);
  }
  const line = setupLine(settings);
  const page = phonePage(settings);
  if (process.stdout.isTTY) {
    console.log(`\nPoint the camera of your iPhone or iPad (iOS 27 or later) at this. It opens a page with the steps:\n\n${forTerminal(qr(page))}\n`);
    console.log(`It holds a key to your phone, so keep it to yourself. No camera? Open this there:\n\n${page}\n`);
  } else {
    console.log(`\nOpen this on the iPhone or iPad (iOS 27 or later). It holds a key to your phone, so keep it to yourself:\n\n${page}\n`);
  }
  console.log(`The steps, in short:

1. Install the free app ntfy, allow notifications, and subscribe to this topic${settings.ntfy === 'https://ntfy.sh' ? '' : ` on ${settings.ntfy}`}:

   ${settings.topic}

2. On the page, add the two Shortcuts, switch on the automation in Shortwire and press Connect.
3. Here: shortwire doctor

Shortwire set up before, or no page? Press its play button in the Shortcuts app and paste this:

   ${line}
`);
  if (!settings.relay) {
    console.log(`Whoever runs ${new URL(settings.ntfy).host} can read what your agent asks and what the phone answers.\nTo keep that on your own computer, see: shortwire serve\n`);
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
  const server = relay(settings.relayKey);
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
    if (!(await doctor(await loadSettings(), await Catalog.load()))) process.exitCode = 1;
  },
  mcp: async () => {
    const catalog = await Catalog.load();
    await serveMcp(await phone(catalog), catalog);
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
