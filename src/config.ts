import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Config } from './types.js';

export const configPath = () => process.env.SHORTWIRE_CONFIG || join(homedir(), '.config', 'shortwire', 'config.json');
export async function readConfig(): Promise<Config> {
  const text = await readFile(configPath(), 'utf8');
  const value = JSON.parse(text) as Config;
  if (!value.base || !value.key || !value.ntfy) throw new Error('Config is missing base, key, or ntfy. Run shortwire setup.');
  return value;
}
export async function saveConfig(config: Config): Promise<void> {
  const path = configPath();
  await mkdir(join(path, '..'), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
}
export function newBase(): string { return `sw-${randomBytes(16).toString('hex')}`; }
export function newKey(): string { return randomBytes(32).toString('hex'); }
