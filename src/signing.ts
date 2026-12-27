import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import type { Job } from './types.js';
export function signature(key: string, id: string, t: number, run: string, args: string): string {
  return createHash('sha256').update(`${key}\n${id}\n${t}\n${run}\n${args}\n${key}`, 'utf8').digest('hex');
}
export function makeJob(key: string, run: string, args: string): Job {
  const id = randomUUID(); const t = Math.floor(Date.now() / 1000);
  return { v: 1, id, t, run, args, sig: signature(key, id, t, run, args) };
}
export function validSignature(key: string, job: Job): boolean {
  const a = Buffer.from(job.sig || '', 'utf8'); const b = Buffer.from(signature(key, job.id, job.t, job.run, job.args), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
