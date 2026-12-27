import type { Answer, Config, Job } from './types.js';

const MAX_BODY = 64 * 1024;
function baseUrl(value: string): string { return value.replace(/\/+$/, ''); }
function authHeaders(config: Config): Record<string, string> { return config.token ? { Authorization: `Bearer ${config.token}` } : {}; }
async function readLimited(response: Response): Promise<string> {
  const length = Number(response.headers.get('content-length') || 0);
  if (length > MAX_BODY) throw new Error('Relay response is too large.');
  const text = await response.text();
  if (Buffer.byteLength(text) > MAX_BODY) throw new Error('Relay response is too large.');
  return text;
}
async function request(url: string, init: RequestInit, timeout = 4000): Promise<Response> {
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeout);
  try { return await fetch(url, { ...init, signal: controller.signal }); }
  catch (e) { if ((e as Error).name === 'AbortError') throw new Error('Relay request timed out.'); throw e; }
  finally { clearTimeout(timer); }
}
async function postWithRetry(url: string, body: string, headers: Record<string, string>): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
    if (response.ok) { await readLimited(response); return; }
    if (response.status === 429 && attempt < 3) {
      const retry = Math.min(3000, Math.max(100, Number(response.headers.get('retry-after') || 1) * 1000));
      await new Promise(resolve => setTimeout(resolve, retry)); continue;
    }
    const detail = (await readLimited(response)).slice(0, 300);
    if (response.status === 400 && /clock|time|skew/i.test(detail)) throw new Error(`Relay rejected the job because the clocks differ. Check the phone and computer time. ${detail}`);
    throw new Error(`Relay returned HTTP ${response.status}${detail ? `: ${detail}` : ''}.`);
  }
  throw new Error('Relay rate limit did not clear.');
}
function ntfyUrl(config: Config, topic: string): string { return `${baseUrl(config.ntfy)}/${encodeURIComponent(topic)}`; }

export class Transport {
  constructor(private readonly config: Config) {}
  async submit(job: Job): Promise<void> {
    const body = JSON.stringify(job);
    if (Buffer.byteLength(body) > MAX_BODY) throw new Error('Job is too large.');
    if (this.config.relay) await postWithRetry(`${baseUrl(this.config.relay)}/jobs`, body, { 'X-Shortwire-Key': this.config.key });
    else await postWithRetry(ntfyUrl(this.config, `${this.config.base}-jobs`), body, authHeaders(this.config));
  }
  async wake(): Promise<void> {
    await postWithRetry(ntfyUrl(this.config, this.config.base), '', { ...authHeaders(this.config), Title: 'shortwire', 'X-Title': 'shortwire' });
  }
  async answers(id: string): Promise<Answer | undefined> {
    let response: Response;
    const url = this.config.relay ? `${baseUrl(this.config.relay)}/answers?id=${encodeURIComponent(id)}` : `${ntfyUrl(this.config, `${this.config.base}-answers`)}/json?since=all`;
    const headers = this.config.relay ? { 'X-Shortwire-Key': this.config.key } : authHeaders(this.config);
    for (let attempt = 0; ; attempt++) {
      response = await request(url, { headers });
      if (response.status !== 429 || attempt >= 3) break;
      await readLimited(response);
      await new Promise(resolve => setTimeout(resolve, Math.min(3000, Math.max(100, Number(response.headers.get('retry-after') || 1) * 1000))));
    }
    if (response.status === 404 || response.status === 204) { await readLimited(response); return undefined; }
    if (!response.ok) { const detail = (await readLimited(response)).slice(0, 200); throw new Error(`Could not read answers (HTTP ${response.status}${detail ? `: ${detail}` : ''}).`); }
    const text = await readLimited(response); if (!text.trim()) return undefined;
    const values: unknown[] = [];
    for (const line of text.split(/\r?\n/).filter(Boolean)) { try { values.push(JSON.parse(line)); } catch { try { values.push(JSON.parse(text)); break; } catch { throw new Error('Relay returned invalid JSON.'); } } }
    for (const value of values) {
      const item = (value as { message?: unknown }).message ?? value;
      if (typeof item === 'string') { try { const parsed = JSON.parse(item) as Answer; if (parsed.id === id) return parsed; } catch { /* unrelated ntfy event */ } }
      else if (item && typeof item === 'object' && (item as Answer).id === id) return item as Answer;
    }
    return undefined;
  }
  async state(): Promise<unknown> {
    if (!this.config.relay) return { connected: true, relay: 'ntfy', base: this.config.base };
    const response = await request(`${baseUrl(this.config.relay)}/state`, { headers: { 'X-Shortwire-Key': this.config.key } });
    const text = await readLimited(response); if (!response.ok) throw new Error(`Could not read phone state (HTTP ${response.status}).`); return JSON.parse(text || '{}');
  }
}

export async function waitForAnswer(transport: Transport, job: Job, timeoutSeconds: number): Promise<Answer> {
  const deadline = Date.now() + Math.max(1, timeoutSeconds) * 1000;
  const retries = [6000, 12000].map(delay => setTimeout(() => { transport.wake().catch(() => undefined); }, delay));
  try {
    while (Date.now() < deadline) {
      const answer = await transport.answers(job.id).catch(e => { if (Date.now() >= deadline) throw e; return undefined; });
      if (answer) {
        if (!answer.ok && /clock|time|skew/i.test(answer.error || '')) throw new Error(`The phone and computer clocks differ. Check the time on both devices. ${answer.error}`);
        return answer;
      }
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    throw new Error(`Timed out waiting for phone answer after ${timeoutSeconds} seconds. The command was not reported as successful.`);
  } finally { retries.forEach(clearTimeout); }
}
export async function runJob(config: Config, job: Job, timeoutSeconds: number): Promise<Answer> {
  const transport = new Transport(config); await transport.submit(job); await transport.wake(); return waitForAnswer(transport, job, timeoutSeconds);
}
