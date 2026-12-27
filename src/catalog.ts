/** The commands the packs can run, from packs/catalog.json, and the check of what is asked of them. */
import { readFile } from 'node:fs/promises';

export interface Argument {
  name: string;
  type: 'string' | 'number' | 'boolean';
  required?: boolean;
  min?: number;
  max?: number;
  values?: string[];
  does: string;
}

export interface Command {
  name: string;
  pack: string;
  /** `read` only looks. `change` does something. */
  kind: 'read' | 'change';
  does: string;
  args: Argument[];
  ios: string;
  tested: string[];
}

export interface Pack {
  id: string;
  shortcut: string;
  title: string;
  file: string;
}

export type Values = Record<string, string | number | boolean>;

export class Catalog {
  constructor(readonly packs: Pack[], readonly commands: Command[]) {}

  static async load(file = process.env.SHORTWIRE_CATALOG ?? new URL('../packs/catalog.json', import.meta.url)): Promise<Catalog> {
    const { packs, commands } = JSON.parse(await readFile(file, 'utf8'));
    return new Catalog(packs, commands);
  }

  /** Commands whose name, pack or description has every word of the filter. */
  search(filter = ''): Command[] {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    return this.commands.filter(c => {
      const text = `${c.name} ${c.pack} ${c.does}`.toLowerCase();
      return words.every(word => text.includes(word));
    });
  }

  find(name: string): Command {
    const command = this.commands.find(c => c.name === name);
    if (command) return command;
    const near = this.search(name.split('.')[0]).slice(0, 5).map(c => c.name);
    throw new Error(`There is no command called "${name}".` + (near.length ? ` Close: ${near.join(', ')}.` : ' See: shortwire list'));
  }

  shortcutFor(command: Command): string {
    const pack = this.packs.find(p => p.id === command.pack);
    if (!pack) throw new Error(`The catalog has no pack "${command.pack}".`);
    return pack.shortcut;
  }
}

/** `volume level=30`, as a person or an agent would write it. */
export function usage(command: Command): string {
  const args = command.args.map(a => {
    const what = a.values?.join('|') ?? (a.min !== undefined || a.max !== undefined ? `${a.min ?? ''}-${a.max ?? ''}` : a.type === 'boolean' ? 'true|false' : a.type === 'number' ? 'NUMBER' : 'TEXT');
    return a.required ? `${a.name}=${what}` : `[${a.name}=${what}]`;
  });
  return [command.name, ...args].join(' ');
}

/** Turns what was given into the types the command wants, or says what is wrong with it. */
export function check(command: Command, given: Record<string, unknown>): Values {
  const wrong = (why: string) => new Error(`${why} Use: ${usage(command)}`);
  const known = new Map(command.args.map(a => [a.name, a]));
  for (const name of Object.keys(given)) {
    if (!known.has(name)) throw wrong(`${command.name} has no argument "${name}".`);
  }
  const values: Values = {};
  for (const arg of command.args) {
    const value = given[arg.name];
    if (value === undefined || value === null || value === '') {
      if (arg.required) throw wrong(`${command.name} needs "${arg.name}": ${arg.does}`);
      continue;
    }
    const typed = convert(arg, value);
    if (typed === undefined) throw wrong(`"${value}" does not fit ${arg.name}.`);
    values[arg.name] = typed;
  }
  return values;
}

function convert(arg: Argument, value: unknown): string | number | boolean | undefined {
  if (arg.type === 'boolean') {
    return value === true || value === 'true' ? true : value === false || value === 'false' ? false : undefined;
  }
  if (arg.type === 'number') {
    const number = typeof value === 'string' ? Number(value) : value;
    if (typeof number !== 'number' || !Number.isFinite(number)) return undefined;
    return number < (arg.min ?? -Infinity) || number > (arg.max ?? Infinity) ? undefined : number;
  }
  if (typeof value === 'object') return undefined;
  const text = String(value);
  return arg.values && !arg.values.includes(text) ? undefined : text;
}
