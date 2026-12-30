import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { Catalog } from '../dist/catalog.js';
import { Channel } from '../dist/channel.js';
import { doctor } from '../dist/doctor.js';
import { signReply } from '../dist/job.js';
import { NoAnswer, Phone } from '../dist/phone.js';
import { relay } from '../dist/relay.js';
import { loadSettings, newSettings, saveSettings, setupLine } from '../dist/settings.js';
import { fakeBark, fakeNtfy, fakePhone, listen } from './fakes.js';

const catalog = await Catalog.load(new URL('catalog.json', import.meta.url));
const quick = { asleep: [0, 150, 300], awake: [100, 200] };
const answers = {
  battery: () => ({ ok: true, answer: { level: 81, charging: false } }),
  volume: ({ level }) => ({ ok: true, answer: `${level}` }),
  'note.read': ({ title }) => ({ ok: true, answer: title.repeat(2000) }),
  appearance: () => ({ ok: false, error: 'Not now' }),
};
let ntfy, bark, own, closing;
process.env.SHORTWIRE_CONFIG = join(mkdtempSync(join(tmpdir(), 'shortwire-')), 'config.json');

beforeEach(async () => { rmSync(process.env.SHORTWIRE_CONFIG, { force: true }); ntfy = await fakeNtfy(); bark = await fakeBark(); closing = []; });
afterEach(() => { ntfy.close(); bark.close(); for (const close of closing) close(); });

async function start(kind, { wakesLost = 0, behaviour = answers } = {}) {
  let settings = newSettings(ntfy.url);
  if (kind === 'own relay') {
    settings = newSettings(ntfy.url, undefined, 'http://127.0.0.1:1');
    own = relay(() => settings.relayKey);
    settings.relay = await listen(own);
    closing.push(() => { own.closeAllConnections(); own.close(); });
  }
  settings.wake = bark.url;
  const device = fakePhone(setupLine(settings), behaviour);
  bark.onPush = () => { if (wakesLost-- <= 0) device.wake().catch(() => {}); }; // it may outlive the test
  return { settings, device, phone: new Phone(new Channel(settings), catalog, settings.key, quick) };
}

for (const kind of ['ntfy', 'own relay']) {
  test(`${kind}: a command goes out and its answer comes back`, async () => {
    const { phone, device } = await start(kind);
    assert.deepEqual(await phone.run('battery', {}), { level: 81, charging: false });
    assert.equal(await phone.run('volume', { level: '30' }), '30');
    assert.deepEqual(device.ran[1], { shortcut: 'Shortwire Commands', command: 'volume', args: { level: 30 } });
  });

  test(`${kind}: several at once each get their own answer`, async () => {
    const { phone } = await start(kind);
    const levels = [10, 20, 30, 40, 50];
    assert.deepEqual(await Promise.all(levels.map(level => phone.run('volume', { level }))), levels.map(String));
  });

  test(`${kind}: a lost notification is sent again, and the job still runs once`, async () => {
    const { phone, device } = await start(kind, { wakesLost: 1 });
    await phone.run('battery', {});
    assert.equal(device.ran.length, 1);
    assert.equal(bark.pushes.length, 2);
  });

  test(`${kind}: a long answer arrives whole`, async () => {
    const { phone } = await start(kind);
    assert.equal((await phone.run('note.read', { title: 'abcdef' })).length, 12000);
  });

  test(`${kind}: silence is an error, never a success`, async () => {
    const { phone } = await start(kind, { wakesLost: 99 });
    await assert.rejects(phone.run('battery', {}, { timeout: 0.5 }), NoAnswer);
  });

  test(`${kind}: what the phone could not do is an error in its words`, async () => {
    const { phone } = await start(kind);
    await assert.rejects(phone.run('appearance', { mode: 'dark' }), /^Error: Not now$/);
  });

  test(`${kind}: the doctor passes a phone that answers and explains one that does not`, async () => {
    const { settings } = await start(kind);
    const said = [];
    assert.equal(await doctor(settings, catalog, line => said.push(line)), true);
    bark.onPush = () => {};
    assert.equal(await doctor(settings, catalog, line => said.push(line), 0.3), false);
    assert.match(said.at(-1), /arrives switched off/);
  });
}

test('the notification does not say what the job is', async () => {
  const { phone } = await start('ntfy');
  await phone.run('volume', { level: 30 });
  const [push] = bark.pushes;
  assert.doesNotMatch(JSON.stringify({ ...push, level: undefined }), /volume|level|30/);
  assert.equal(ntfy.published.filter(m => m.pushed).length, 0); // nobody uses the ntfy app, so ntfy.sh need not send anything to phones
  assert.deepEqual([push.title, push.level, push.id, push.isArchive], ['shortwire', 'passive', 'shortwire', '0']); // no banner, one line instead of a stack, no history
});

test('the newest address of the phone counts, and only a signed one', async () => {
  const { settings, phone } = await start('ntfy');
  const say = (wake, key = settings.key) => {
    const reply = { id: 'connected', body: JSON.stringify({ ok: true, answer: { wake } }) };
    return fetch(`${ntfy.url}/${settings.topic}-answers`, { method: 'POST', body: JSON.stringify({ v: 1, ...reply, sig: signReply(key, reply) }) });
  };
  delete settings.wake;
  await say(bark.url.replace('example', 'earlier'));
  await say(bark.url);
  await say('https://evil.example/aaaaaaaaaaaaaaaaaaaaaa', 'f'.repeat(64));
  assert.deepEqual(await phone.run('battery', {}), { level: 81, charging: false });
  assert.equal((await loadSettings()).wake, bark.url);
});

test('a phone that has just answered is not notified again', async () => {
  const { phone, device } = await start('ntfy');
  await phone.run('battery', {});
  const looking = setInterval(device.wake, 20);
  await phone.run('battery', {});
  clearInterval(looking);
  assert.equal(bark.pushes.length, 1);
});

test('a new process knows that the phone is still looking', async () => {
  const { phone, settings, device } = await start('ntfy');
  const note = join(mkdtempSync(join(tmpdir(), 'shortwire-')), 'answered');
  await new Phone(new Channel(settings), catalog, settings.key, quick, note).run('battery', {});
  const looking = setInterval(device.wake, 20);
  await new Phone(new Channel(settings), catalog, settings.key, quick, note).run('battery', {});
  clearInterval(looking);
  assert.equal(bark.pushes.length, 1);
  utimesSync(note, 0, 0);
  await new Phone(new Channel(settings), catalog, settings.key, quick, note).run('battery', {});
  assert.equal(bark.pushes.length, 2);
});

test('waiting takes one request, not many: ntfy.sh gives out one every five seconds', async () => {
  const { phone } = await start('ntfy', { wakesLost: 99 });
  await assert.rejects(phone.run('battery', {}, { timeout: 0.6 }));
  assert.equal(ntfy.polls, 0);
});

test('a connection that breaks is picked up again', async () => {
  const { phone } = await start('ntfy', { behaviour: { battery: async () => {
    ntfy.dropConnections();
    return { ok: true, answer: 'still here' };
  } } });
  assert.equal(await phone.run('battery', {}), 'still here');
});

test('answers to other jobs, and things that are not answers, are passed over', async () => {
  const { phone, settings } = await start('ntfy', { behaviour: { battery: async () => {
    for (const body of ['hello', '{"id":7}', '{"id":"other","ok":true,"answer":"wrong"}']) await fetch(`${ntfy.url}/${settings.topic}-answers`, { method: 'POST', body });
    return { ok: true, answer: 'right' };
  } } });
  assert.equal(await phone.run('battery', {}), 'right');
});

test('a different key on the phone is refused there', async () => {
  const { settings, device } = await start('ntfy');
  const stranger = new Phone(new Channel(settings), catalog, 'f'.repeat(64), quick);
  await assert.rejects(stranger.run('battery', {}, { timeout: 0.6 }), /different keys/);
  assert.equal(device.ran.length, 0);
});

test('an answer made up by whoever runs the relay is not believed', async () => {
  const { phone, settings } = await start('ntfy', { behaviour: { battery: async () => {
    const job = JSON.parse(ntfy.published.find(m => m.message.includes('"sig"')).message);
    const made = JSON.stringify({ ok: true, answer: 'made up' });
    const fakes = [{ body: made }, { body: made, sig: job.sig }, { body: made, sig: signReply('f'.repeat(64), { id: job.id, body: made }) }, { ok: true, answer: 'made up' }];
    for (const fake of fakes) await fetch(`${ntfy.url}/${settings.topic}-answers`, { method: 'POST', body: JSON.stringify({ v: 1, id: job.id, ...fake }) });
    return { ok: true, answer: 'true' };
  } } });
  assert.equal(await phone.run('battery', {}), 'true');
});

test('the daily limit is reported at once', async () => {
  const { phone } = await start('ntfy');
  ntfy.refuse = ['limit reached: daily message quota reached'];
  await assert.rejects(phone.run('battery', {}), /250 a day/);
});

test('too long for ntfy is said before anything is sent', async () => {
  const { phone } = await start('ntfy');
  await assert.rejects(phone.run('note.read', { title: 'æ'.repeat(2500) }), /too long/);
  assert.equal(ntfy.published.length, 0);
});

test('giving up ends the wait', async () => {
  const { phone } = await start('ntfy', { wakesLost: 99 });
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 50);
  await assert.rejects(phone.run('battery', {}, { signal: stop.signal }), { name: 'AbortError' });
});

test('the doctor does not need ntfy when there is an own relay', async () => {
  const { settings } = await start('own relay');
  settings.ntfy = 'http://127.0.0.1:1';
  assert.equal(await doctor(settings, catalog, () => {}), true);
});

test('a setup that was waiting does not come back over a newer one', async () => {
  const old = newSettings(ntfy.url), newer = { ...newSettings(ntfy.url), only: 'battery' };
  await saveSettings(old);
  const waiting = new Channel(old).connect(2);
  await saveSettings(newer);
  await fakePhone(setupLine({ ...old, wake: bark.url }), {}).connect();
  await assert.rejects(waiting, /set up again meanwhile/);
  assert.deepEqual(await loadSettings(), newer);
});

test('an error after the job was sent says that it may still run', async () => {
  const { phone } = await start('ntfy');
  bark.knows = false;
  await assert.rejects(phone.run('volume', { level: 1 }), /Bark does not know this phone[\s\S]*may still run/);
  const { phone: other, settings } = await start('ntfy');
  delete settings.wake;
  await assert.rejects(other.run('volume', { level: 1 }, { timeout: 8 }), error => /not connected/.test(error.message) && !/may still run/.test(error.message));
  assert.equal(ntfy.published.filter(m => m.topic === `${settings.topic}-jobs`).length, 0);
});

test('a phone with a new Bark is found again', async () => {
  const { phone, settings } = await start('ntfy');
  await saveSettings(settings);
  settings.wake = bark.url.replace('example', 'removed');
  await fakePhone(setupLine({ ...settings, wake: bark.url }), {}).connect();
  assert.deepEqual(await phone.run('battery', {}), { level: 81, charging: false });
  assert.equal((await loadSettings()).wake, bark.url);
});

test('the doctor tries only what the phone allows, and says what it could not show', async () => {
  const { settings, device } = await start('ntfy');
  const said = [], say = line => said.push(line);
  assert.equal(await doctor({ ...settings, only: 'volume' }, catalog, say), true);
  assert.match(said.at(-1), /not tested/);
  assert.equal(device.ran.length, 0);
  const note = join(mkdtempSync(join(tmpdir(), 'shortwire-')), 'answered');
  assert.equal(await doctor(settings, catalog, say, 5, note), true);
  assert.match(said.at(-1), /^ok/);
  const looking = setInterval(device.wake, 50);
  assert.equal(await doctor(settings, catalog, say, 5, note), true);
  clearInterval(looking);
  assert.match(said.at(-1), /still listening/);
});

test('a relay takes a new key at once, and never an empty one', async () => {
  let key = 'one';
  const server = relay(() => key);
  const url = `${await listen(server)}/jobs/json?poll=1`;
  closing.push(() => server.close());
  const status = async given => (await fetch(url, { headers: { 'X-Shortwire-Key': given } })).status;
  assert.equal(await status('one'), 200);
  key = 'two';
  assert.deepEqual([await status('one'), await status('two')], [401, 200]);
  key = '';
  assert.equal(await status(''), 401);
});

test('nobody gets anything from the relay without its key', async () => {
  const { settings } = await start('own relay');
  for (const key of ['', 'wrong', settings.key]) {
    const response = await fetch(`${settings.relay}/jobs/json?poll=1&since=2m`, { headers: { 'X-Shortwire-Key': key } });
    assert.equal(response.status, 401);
  }
  const response = await fetch(`${settings.relay}/jobs`, { method: 'POST', body: 'x'.repeat(1_100_000), headers: { 'X-Shortwire-Key': settings.relayKey } });
  assert.equal(response.status, 413);
});

/** Volume, on a phone that takes its time or gives up, as many times as told. */
async function forgetful(kind, first) {
  let times = 0;
  const own = { ...answers, volume: ({ level }) => (times++ ? answers.volume({ level }) : first(level)) };
  const started = await start(kind, { behaviour: own });
  const file = join(mkdtempSync(join(tmpdir(), 'shortwire-')), 'answered');
  // Each `shortwire run` is a process of its own, so each try gets a new Phone.
  return { ...started, again: (level = 30, more = {}) => new Phone(new Channel(started.settings), catalog, started.settings.key, quick, file).run('volume', { level }, { timeout: 0.6, ...more }) };
}

for (const kind of ['ntfy', 'own relay']) {
  test(`${kind}: a change whose answer was late is not made twice when it is repeated`, async () => {
    const { device, again } = await forgetful(kind, async level => { await new Promise(done => setTimeout(done, 1000)); return { ok: true, answer: `late ${level}` }; });
    await assert.rejects(again(), NoAnswer);
    assert.equal(await again(30, { timeout: 5 }), 'late 30');
    assert.equal(device.ran.length, 1);
    assert.equal(await again(30, { timeout: 5 }), '30'); // answered, so the next one is a new wish
    assert.equal(device.ran.length, 2);
  });
}

test('a repeated change that the phone never got is made once', async () => {
  const { device, again } = await forgetful('ntfy', level => ({ ok: true, answer: `${level}` }));
  const push = bark.onPush;
  bark.onPush = () => {};
  await assert.rejects(again(), NoAnswer);
  bark.onPush = push;
  assert.equal(await again(30, { timeout: 5 }), '30');
  assert.equal(device.ran.length, 1);
});

test('a change that failed on the phone can be made at the third try', async () => {
  const { device, again } = await forgetful('ntfy', () => new Promise(() => {})); // a failed action ends the Shortcut without an answer
  await assert.rejects(again(), /may have run/);
  await assert.rejects(again(30, { timeout: 2.5 }), /ran once at most/);
  assert.equal(device.ran.length, 1);
  assert.equal(await again(30, { timeout: 5 }), '30');
  assert.equal(device.ran.length, 2);
});

test('another change, or a no from the phone, is not taken for a repeat', async () => {
  const { device, again } = await forgetful('ntfy', () => new Promise(() => {}));
  await assert.rejects(again(30), NoAnswer);
  assert.equal(await again(40, { timeout: 5 }), '40');
  const { phone, device: other } = await start('ntfy');
  for (let i = 0; i < 2; i++) await assert.rejects(phone.run('appearance', { mode: 'dark' }), /Not now/);
  assert.equal(other.ran.length, 2);
  assert.equal(device.ran.length, 2);
});

test('a client that stops waiting and repeats gets the same job', async () => {
  const { device, again } = await forgetful('ntfy', async level => { await new Promise(done => setTimeout(done, 700)); return { ok: true, answer: `late ${level}` }; });
  await assert.rejects(again(30, { timeout: 9, signal: AbortSignal.timeout(400) }));
  assert.equal(await again(30, { timeout: 5 }), 'late 30');
  assert.equal(device.ran.length, 1);
});
