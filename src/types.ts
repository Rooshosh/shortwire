export type ArgSpec = { name: string; type: string; min?: number; max?: number; required?: boolean; does?: string };
export type CommandSpec = { name: string; pack: string; kind: 'read' | 'change'; does?: string; args?: ArgSpec[]; ios?: string; tested?: string[] };
export type Catalog = { v: number; packs: Array<Record<string, unknown>>; commands: CommandSpec[] };
export type Config = { base: string; key: string; ntfy: string; relay?: string; token?: string };
export type Job = { v: 1; id: string; t: number; run: string; args: string; sig: string };
export type Answer = { v?: 1; id: string; ok: boolean; answer?: unknown; error?: string };
