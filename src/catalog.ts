import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Catalog, CommandSpec } from './types.js';

export async function loadCatalog(path?: string): Promise<Catalog> {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const paths = path ? [path] : [join(root, 'packs', 'catalog.json'), join(root, 'test', 'catalog.json')];
  let last: unknown;
  for (const p of paths) try { return JSON.parse(await readFile(p, 'utf8')) as Catalog; } catch (e) { last = e; }
  throw new Error(`Could not read packs/catalog.json${last instanceof Error ? ` (${last.message})` : ''}`);
}
export function findCommand(catalog: Catalog, name: string): CommandSpec {
  const command = catalog.commands.find(c => c.name === name);
  if (!command) throw new Error(`Unknown command '${name}'. Run shortwire list.`);
  return command;
}
export function validateArgs(command: CommandSpec, supplied: Record<string, unknown>): void {
  const specs = command.args || [];
  const allowed = new Set(specs.map(a => a.name));
  for (const name of Object.keys(supplied)) if (!allowed.has(name)) throw new Error(`${command.name}: argument '${name}' is not allowed. Allowed: ${specs.map(a => a.name).join(', ') || 'none'}.`);
  for (const spec of specs) {
    const value = supplied[spec.name];
    if (value === undefined || value === null || value === '') {
      if (spec.required) throw new Error(`${command.name}: argument '${spec.name}' is required${range(spec)}.`);
      continue;
    }
    if (spec.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error(`${command.name}: '${spec.name}' must be a number${range(spec)}.`);
    if (spec.type === 'boolean' && typeof value !== 'boolean') throw new Error(`${command.name}: '${spec.name}' must be true or false.`);
    if (spec.type === 'string' && typeof value !== 'string') throw new Error(`${command.name}: '${spec.name}' must be text.`);
    if (typeof value === 'number' && ((spec.min !== undefined && value < spec.min) || (spec.max !== undefined && value > spec.max))) throw new Error(`${command.name}: '${spec.name}' must be between ${spec.min ?? '-∞'} and ${spec.max ?? '∞'}.`);
  }
}
function range(a: { min?: number; max?: number }): string { return a.min !== undefined || a.max !== undefined ? ` (${a.min ?? '-∞'} to ${a.max ?? '∞'})` : ''; }
