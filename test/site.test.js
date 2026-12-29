// The install page makes the setup line again from the link in the QR code. It has to be the same one, and the page has to run at all.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { barkAddress, newSettings, phonePage, setupLine } from '../dist/settings.js';

const root = new URL('../', import.meta.url);
const page = readFileSync(new URL('site/index.html', root), 'utf8');
const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
const functions = script.slice(script.indexOf('function readOwn'), script.indexOf('const find'));
const { readOwn, setupLine: again, barkAddress: found } = new Function(`${functions}; return { readOwn, setupLine, barkAddress };`)();

test('the page makes the same setup line as the computer', () => {
  const kinds = [
    ['https://ntfy.sh'], ['https://ntfy.sh', 'tk_abc'], ['https://ntfy.example:8443/sub', 'tk_æ+/='],
    ['https://ntfy.sh', undefined, 'https://me.example/'], ['http://10.0.0.2:8080', undefined, 'http://10.0.0.2:8787'],
  ];
  for (const kind of kinds) {
    for (const only of [undefined, 'battery timer.left clipboard.set']) {
      const settings = { ...newSettings(...kind), ...(only && { only }) };
      assert.equal(again(readOwn(new URL(phonePage(settings)).hash)), setupLine(settings), kind.join(' '));
      const wake = 'https://api.day.app/abc';
      assert.equal(again({ ...readOwn(new URL(phonePage(settings)).hash), wake }), setupLine({ ...settings, wake }));
    }
  }
});

test('the address of the phone is found in whatever Bark copies', () => {
  const key = 'exampleKeyFromBark0000', at = `https://api.day.app/${key}`;
  const copied = {
    [at]: at,
    [`${at}/Title/Body?group=a&ttl=1`]: at,
    [`curl -X GET '${at}/Title/Body?group=a'`]: at,
    [`curl -X POST ${at} \\\n  -d'body=x'`]: at,
    [`curl -X POST https://api.day.app/push \\\n -d '{\n "title": "x",\n "device_key": "${key}"}'`]: at,
    [`https://me.example:8080/bark/${key}/x`]: `https://me.example:8080/bark/${key}`,
    '': undefined, hello: undefined, 'https://api.day.app/': undefined, 'https://api.day.app/short/Title': undefined, 'javascript:alert(1)//abcdefghijklmnopqrst': undefined,
  };
  for (const [text, address] of Object.entries(copied)) for (const find of [found, barkAddress]) assert.equal(find(text), address, text);
});

test('the page refuses a link that somebody has changed', () => {
  const good = new URL(phonePage(newSettings('https://ntfy.sh'))).hash;
  assert.ok(readOwn(good));
  for (const bad of ['', '#', good.slice(0, -1), `${good}&x=1`, `${good}&n=javascript:alert(1)`, `${good}&k=${'0'.repeat(64)}`, `${good}&r=https://me.example`, good.replace('sw-', '%3Cb')]) {
    assert.equal(readOwn(bad), undefined, bad);
  }
});

test('the page allows its own script and nothing else, and both Shortcuts in it exist', () => {
  const policy = page.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(policy.startsWith("default-src 'none'"));
  assert.ok(policy.includes(`'sha256-${createHash('sha256').update(script).digest('base64')}'`), 'the script changed: put its new SHA-256 in the policy');
  const listed = JSON.parse(page.match(/id="list">([\s\S]*?)<\/script>/)[1]);
  const { shortcut } = JSON.parse(readFileSync(new URL('packs/catalog.json', root)));
  assert.deepEqual(listed.map(one => one.name).sort(), ['Shortwire', shortcut].sort());
  for (const one of listed) {
    assert.ok(existsSync(new URL(`dist-shortcuts/${encodeURIComponent(one.file)}`, root)), one.file);
    assert.match(one.link, /^(https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32})?$/);
  }
});
