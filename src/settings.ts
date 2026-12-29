/** What both sides must know: where messages go, and the key that signs them. */
import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface Settings {
  /** The ntfy server that keeps jobs and answers until the other side fetches them, unless `relay` is set. */
  ntfy: string;
  ntfyToken?: string;
  topic: string;
  /** Signs every job. Only the computer and the phone have it. */
  key: string;
  /** The address of `shortwire serve`, as the phone reaches it. */
  relay?: string;
  relayKey?: string;
  /** The address of the Bark app on the phone, which wakes it. The phone sends it when it is connected. */
  wake?: string;
  /** When that became known, in seconds. Only what the phone says later can replace it. */
  wakeAt?: number;
  /** The commands the phone may run, with spaces between. Without it: all. The phone keeps to it, whatever this computer sends. */
  only?: string;
}

export const settingsFile = () =>
  process.env.SHORTWIRE_CONFIG ?? join(homedir(), '.config', 'shortwire', 'config.json');

const secret = (bytes: number) => randomBytes(bytes).toString('hex');

export function newSettings(ntfy: string, ntfyToken?: string, relay?: string): Settings {
  const plain = (address: string) => {
    const url = new URL(address);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`${address} is not a web address`);
    return url.href.replace(/\/+$/, '');
  };
  return {
    ntfy: plain(ntfy),
    ...(ntfyToken && { ntfyToken }),
    topic: `sw-${secret(16)}`,
    key: secret(32),
    ...(relay && { relay: plain(relay), relayKey: secret(32) }),
  };
}

export async function saveSettings(settings: Settings): Promise<void> {
  const file = settingsFile();
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
  await chmod(file, 0o600); // the mode above does not apply to a file that was already there
}

export async function loadSettings(): Promise<Settings> {
  let text: string;
  try {
    text = await readFile(settingsFile(), 'utf8');
  } catch {
    throw new Error('shortwire is not set up on this computer. Run: shortwire setup');
  }
  const settings = JSON.parse(text) as Settings;
  if (!settings.ntfy || !settings.topic || !settings.key) {
    throw new Error(`${settingsFile()} is incomplete. Run: shortwire setup --new`);
  }
  return settings;
}

/** Adds what the phone said to the settings, unless they were replaced while we waited: an old setup must not come back over a new one. */
export async function saveWake(settings: Settings, wake: string): Promise<void> {
  const now = await loadSettings().catch(() => settings);
  if (now.key !== settings.key || now.topic !== settings.topic) throw new Error('shortwire was set up again meanwhile, so this one no longer counts.');
  settings.wake = wake;
  settings.wakeAt = Math.floor(Date.now() / 1000);
  await saveSettings({ ...now, wake, wakeAt: settings.wakeAt });
}

/** The phone's own address, out of whatever Bark's copy button gave: the address alone or an example with it. site/index.html does the same. */
export function barkAddress(text: string): string | undefined {
  const [, server, path = ''] = text.match(/(https?:\/\/[^\s"'\\/?#]+)(\/[^\s"'\\?#]*)?/) ?? [];
  if (!server) return undefined;
  const parts = path.split('/').slice(1);
  const at = parts.findIndex(part => /^[A-Za-z0-9]{16,64}$/.test(part));
  if (at >= 0) return [server, ...parts.slice(0, at + 1)].join('/');
  const key = text.match(/"device_key"\s*:\s*"([A-Za-z0-9]{16,64})"/)?.[1];
  return key && [server, ...parts.filter(part => part && part !== 'push'), key].join('/');
}

const PAGE = 'https://rooshosh.github.io/shortwire/';

/**
 * The page that takes a person through the steps on the phone. What is theirs comes after the #, which a browser keeps
 * to itself. site/index.html makes the setup line from it again.
 */
export function phonePage(s: Settings): string {
  const own: [string, string | undefined][] = [
    ['t', s.topic],
    ['k', s.key],
    ['n', s.ntfy === 'https://ntfy.sh' ? undefined : s.ntfy],
    ['a', s.relay ? undefined : authOf(s)],
    ['r', s.relay],
    ['rk', s.relayKey],
    ['o', s.only],
  ];
  return `${PAGE}#${own.flatMap(([name, value]) => (value ? [`${name}=${encodeURIComponent(value)}`] : [])).join('&')}`;
}

/** A Shortcut cannot be given a header for one server only, and ntfy takes its token in the address too. */
function authOf(s: Settings): string {
  return s.ntfyToken ? Buffer.from(`Bearer ${s.ntfyToken}`).toString('base64url') : '';
}

/** The one line that is pasted into the Shortcut. packs/shortwire.py reads it. */
export function setupLine(s: Settings): string {
  const at = s.relay ?? `${s.ntfy}/${s.topic}-`;
  const slash = s.relay ? '/' : '';
  const token = s.relay ? '' : authOf(s);
  const auth = token && `auth=${token}`;
  return JSON.stringify({
    v: 1,
    jobs: `${at}${slash}jobs/raw?poll=1&since=2m${auth && `&${auth}`}`,
    // Nobody subscribes to this with the ntfy app, so ntfy need not pass it on to phones.
    answers: `${at}${slash}answers${s.relay ? '' : `?firebase=no${auth && `&${auth}`}`}`,
    key: s.key,
    ...(s.relayKey && { relay_key: s.relayKey }),
    ...(s.only && { only: s.only }),
    ...(s.wake && { wake: s.wake }),
  });
}
