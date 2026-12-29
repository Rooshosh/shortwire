import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { after, test } from 'node:test';
import { Catalog, check, usage } from '../dist/catalog.js';
import { makeJob, sign } from '../dist/job.js';
import { qr } from '../dist/qr.js';
import { newSettings, phonePage, setupLine } from '../dist/settings.js';
import { fakeBark, fakeNtfy, fakePhone } from './fakes.js';

const folder = await mkdtemp(join(tmpdir(), 'shortwire-'));
const file = join(folder, 'deep', 'config.json');
const env = { ...process.env, SHORTWIRE_CONFIG: file, SHORTWIRE_CATALOG: fileURLToPath(new URL('catalog.json', import.meta.url)) };
after(() => rm(folder, { recursive: true }));

const cli = (...args) => new Promise(resolve => {
  execFile(process.execPath, [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), ...args], { env }, (error, out, err) => resolve({ code: error?.code ?? 0, out, err }));
});

test('from setup to an answer, as a person would do it', async () => {
  const ntfy = await fakeNtfy(), bark = await fakeBark();
  assert.match((await cli('run', 'battery')).err, /shortwire setup/);

  const { out } = await cli('setup', '--ntfy', ntfy.url);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const own = await readFile(file, 'utf8');
  assert.ok(out.includes(`#t=${JSON.parse(own).topic}`));
  // The page puts together the line, with what Bark copied.
  const phone = fakePhone(setupLine({ ...JSON.parse(own), wake: bark.url }), { battery: () => ({ ok: true, answer: { level: 81 } }), volume: ({ level }) => ({ ok: true, answer: `Volume ${level}` }) });
  bark.onPush = () => phone.wake().catch(() => {});

  assert.match((await cli('run', 'battery', '--timeout', '8')).err, /not connected yet/);
  await phone.connect();

  assert.deepEqual(await cli('run', 'battery', '--json'), { code: 0, out: '{"level":81}\n', err: '' });
  assert.equal((await cli('run', 'volume', 'level=30')).out, 'Volume 30\n');
  const wrong = await cli('run', 'volume', 'level=300');
  assert.equal(wrong.code, 1);
  assert.match(wrong.err, /level=0-100/);
  bark.knows = false;
  await new Promise(done => setTimeout(done, 50));
  await rm(`${file}.answered`);
  assert.match((await cli('run', 'battery', '--timeout', '3')).err, /Bark does not know this phone/);
  ntfy.close();
  bark.close();

  const before = await readFile(file, 'utf8');
  await cli('setup');
  assert.equal(await readFile(file, 'utf8'), before, 'setup shows the line again and changes nothing');
  const again = await cli('setup', '--new');
  assert.notEqual(await readFile(file, 'utf8'), before);
  assert.equal(JSON.parse(again.out.match(/\{"v":1.*\}/)[0]).wake, bark.url, 'the phone that is set up sends its address once more');
  assert.match((await cli('setup', '--bark', 'hello')).err, /not an address from Bark/);
  await cli('setup', '--bark', `curl ${bark.url}/Title/Body`);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).wake, bark.url);
});

test('a new key opens no more than the old one, and a mistake changes nothing', async () => {
  const saved = async () => JSON.parse(await readFile(file, 'utf8'));
  await cli('setup', '--new', '--relay', 'https://me.example', '--only', 'battery');
  const before = await saved();
  await cli('setup', '--new');
  const after = await saved();
  assert.notEqual(after.key, before.key);
  assert.notEqual(after.relayKey, before.relayKey);
  assert.deepEqual([after.relay, after.only, after.wake], ['https://me.example', 'battery', undefined]);
  for (const wrong of [['--only', 'batery-typo'], ['--only', ''], ['--bark', 'hello'], ['--relay', 'nonsense']]) {
    assert.equal((await cli('setup', '--new', ...wrong)).code, 1, wrong.join(' '));
    assert.deepEqual(await saved(), after);
  }
  assert.match((await cli('setup', '--ntfy', 'https://ntfy.example')).err, /add --new/);
  await cli('setup', '--new', '--ntfy', 'https://ntfy.example', '--only', 'all');
  const moved = await saved();
  assert.deepEqual([moved.ntfy, moved.relay, moved.only], ['https://ntfy.example', undefined, undefined]);
});

test('an MCP server that is running uses the new key after setup --new', async () => {
  const ntfy = await fakeNtfy();
  await cli('setup', '--new', '--ntfy', ntfy.url, '--bark', 'https://127.0.0.1:1/exampleKeyFromBark0000');
  const server = spawn(process.execPath, [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), 'mcp'], { env });
  const replies = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
  const run = async id => {
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'read_phone', arguments: { command: 'battery' } } }) + '\n');
    await replies.next();
    return ntfy.published.at(-1).topic;
  };
  const before = await run(1);
  await cli('setup', '--new', '--bark', 'https://127.0.0.1:1/exampleKeyFromBark0000');
  const after = await run(2);
  server.kill();
  ntfy.close();
  assert.notEqual(before, after);
  assert.equal(after, `${JSON.parse(await readFile(file, 'utf8')).topic}-jobs`);
});

test('unknown things are errors that help', async () => {
  assert.match((await cli('run', 'note')).err, /Close: note.read/);
  assert.match((await cli('list', 'nothing-like-this')).err, /No command/);
  assert.equal((await cli('dance')).code, 1);
  assert.match((await cli('list')).out, /! volume level=0-100/);
});

test('arguments are checked before anything is sent', async () => {
  const catalog = await Catalog.load(new URL('catalog.json', import.meta.url));
  const [volume, appearance] = ['volume', 'appearance'].map(name => catalog.find(name));
  assert.deepEqual(check(volume, { level: '30' }), { level: 30 });
  for (const bad of [{}, { level: 'loud' }, { level: -1 }, { level: 30, extra: 1 }]) assert.throws(() => check(volume, bad), /Use: volume level=0-100/);
  assert.throws(() => check(appearance, { mode: 'blue' }), /light\|dark/);
  assert.equal(usage(appearance), 'appearance mode=light|dark');
});

test('the signature covers every part of a job', () => {
  const key = 'k'.repeat(64);
  const job = makeJob(key, 'Shortwire Device', { command: 'volume', level: 30 });
  assert.equal(sign(key, job), job.sig);
  for (const change of [{ id: 'x' }, { t: job.t + 1 }, { run: 'Other' }, { args: '{}' }]) assert.notEqual(sign(key, { ...job, ...change }), job.sig);
});

test('the setup line fits a private ntfy server and an own relay', () => {
  const secured = JSON.parse(setupLine(newSettings('https://ntfy.example/', 'tk_1')));
  assert.match(secured.jobs, /^https:\/\/ntfy\.example\/sw-[0-9a-f]{32}-jobs\/raw\?poll=1&since=2m&auth=[\w-]+$/);
  assert.match(secured.answers, /-answers\?firebase=no&auth=/);
  const own = JSON.parse(setupLine(newSettings('https://ntfy.sh', undefined, 'https://me.example/')));
  assert.equal(own.jobs, 'https://me.example/jobs/raw?poll=1&since=2m');
  assert.equal(own.answers, 'https://me.example/answers');
  assert.ok(own.relay_key && own.relay_key !== own.key);
});

test('the link for the phone keeps what is personal behind the #', () => {
  const plain = newSettings('https://ntfy.sh');
  const [page, own] = phonePage(plain).split('#');
  assert.equal(page, 'https://rooshosh.github.io/shortwire/');
  assert.equal(own, `t=${plain.topic}&k=${plain.key}`);
  const more = new URLSearchParams(phonePage(newSettings('https://ntfy.example', 'tk_1', 'https://me.example')).split('#')[1]);
  assert.deepEqual([more.get('n'), more.get('r'), more.has('rk'), more.has('a')], ['https://ntfy.example', 'https://me.example', true, false]);
});

test('QR codes are the ones that two independent readers could read', () => {
  // Every version from 1 to 20 was read back with zbar when this was written; these are three of them.
  const print = text => createHash('sha256').update(qr(text).map(row => row.map(Number).join('')).join('\n')).digest('hex').slice(0, 16);
  assert.deepEqual(['shortwire', 'shortwire '.repeat(16), 'shortwire '.repeat(80)].map(print), ['26f07377fbc613a4', '3ed819e20663df2f', '5dbe65abe85d4383']);
  assert.throws(() => qr('x'.repeat(859)), /Too long/);
});
