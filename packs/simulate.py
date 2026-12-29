#!/usr/bin/env python3
"""Run commands in an iOS simulator, the way a phone gets them: a notification, a signed job, an answer.

  simulate.py [--record] [--untested] "battery" "volume level=30" ...

Needs a Mac with Xcode 27 and AXe (https://github.com/cameroncooke/AXe), which taps the screen. The simulator is
called shortwire-test and is made if missing. A small server here plays ntfy; --ntfy URL uses a real one. Questions
from iOS are answered with yes and printed, so this also shows what a person will be asked. --record writes the
commands that answered into tested.json.
"""
import argparse
import hashlib
import http.server
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import uuid

import build
import shortwire

HERE = Path(__file__).resolve().parent
WORK = Path(os.environ.get('SHORTWIRE_TEST', Path.home() / 'shortwire-test'))
DEVICE, IOS = 'shortwire-test', 'com.apple.CoreSimulator.SimRuntime.iOS-27-0'
YES = ['Always Allow', 'Allow Full Access', 'Allow While Using App', 'Allow', 'OK', 'Continue', 'Done']
WAKE = 'https://bark.example/' + 'a' * 22
KEY, BASE, PORT = 'k' * 64, 'sw-' + '0' * 32, 8766


class Relay(http.server.BaseHTTPRequestHandler):
    """The part of ntfy that Shortwire uses: publish to a topic, and poll it."""
    topics = {}

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('content-length') or 0)).decode()
        self.topics.setdefault(self.path[1:], []).append({'time': int(time.time()), 'event': 'message', 'topic': self.path[1:], 'message': body})
        self._reply('{}', 'application/json')

    def do_GET(self):
        topic, form = urllib.parse.urlparse(self.path).path[1:].split('/')
        kept = self.topics.get(topic, [])
        if form == 'raw':
            self._reply(''.join(m['message'] + '\n' for m in kept), 'text/plain; charset=utf-8')
        else:       # with this type Shortcuts sees a file named "json", not text; that is why Shortwire reads /raw
            self._reply(''.join(json.dumps(m) + '\n' for m in kept), 'application/x-ndjson; charset=utf-8')

    def _reply(self, text, kind):
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.end_headers()
        self.wfile.write(text.encode())

    def log_message(self, *_):
        pass


def sh(*command, **more):
    return subprocess.run([str(c) for c in command], capture_output=True, text=True, **more).stdout


class Phone:
    def __init__(self):
        found = re.search(re.escape(DEVICE) + r' \(([0-9A-F-]{36})\)', sh('xcrun', 'simctl', 'list', 'devices'))
        self.udid = found[1] if found else sh('xcrun', 'simctl', 'create', DEVICE, 'com.apple.CoreSimulator.SimDeviceType.iPhone-17', IOS).strip()
        sh('xcrun', 'simctl', 'bootstatus', self.udid, '-b')
        self.tools, self.axe = WORK / 'tools', os.environ.get('AXE') or shutil.which('axe')
        if not self.axe:
            raise SystemExit('AXe is missing. Install it, or set AXE to its path.')
        if not (self.tools / 'read_screen').exists():
            subprocess.run([HERE / 'simulator/build_tools.sh', self.tools], check=True)
        if shortwire.BARK['BundleIdentifier'] not in sh('xcrun', 'simctl', 'listapps', self.udid):
            sh('xcrun', 'simctl', 'install', self.udid, self.tools / 'bark.app')
            sh('xcrun', 'simctl', 'launch', self.udid, shortwire.BARK['BundleIdentifier'])
            time.sleep(3)
            self.say_yes()

    def install(self, shortcuts, line):
        """Put in the ones that changed. A new Shortwire arrives with its automation off, as on a phone."""
        note = WORK / f'installed-{self.udid}.json'
        before = json.loads(note.read_text()) if note.exists() else {}
        now = {s.name: hashlib.sha256(s.file()).hexdigest() for s in shortcuts}
        now[shortwire.NAME] += line
        changed = [s for s in shortcuts if before.get(s.name) != now[s.name]]
        if not changed:
            return
        with tempfile.TemporaryDirectory() as folder:
            for s in changed:
                (Path(folder) / f'{s.name}.shortcut').write_bytes(s.file())
            print(sh('xcrun', 'simctl', 'spawn', self.udid, self.tools / 'library', 'put', folder).strip())
        if shortwire.NAME in [s.name for s in changed]:
            self.turn_on()
            self.set_up(line)
        note.write_text(json.dumps({**before, **now}))

    def set_up(self, line):
        """Start Shortwire and paste the setup line, as a person does."""
        subprocess.run(['xcrun', 'simctl', 'pbcopy', self.udid], input=line, text=True)
        sh('xcrun', 'simctl', 'openurl', self.udid, f'shortcuts://run-shortcut?name={shortwire.NAME}')
        x, y = self.wait_for('Text')
        while 'Paste' not in self.screen():
            sh(self.axe, 'touch', '-x', x + 60, '-y', y, '--down', '--up', '--delay', '1', '--udid', self.udid)
            time.sleep(.5)
        for button in 'Paste', 'Done', 'OK':
            self.tap(*self.wait_for(button))
        for _ in range(14):     # it goes on looking for commands, and iOS asks about the server
            time.sleep(.8)
            question = self.say_yes()
            if question:
                print('asked:', question)
        sh(self.axe, 'button', 'home', '--udid', self.udid)
        print('set up')

    def wait_for(self, words):
        for _ in range(30):
            seen = self.screen()
            if words in seen:
                time.sleep(.4)
                return seen[words]
            time.sleep(.3)
        raise SystemExit(f'"{words}" did not come up. Look at the simulator.')

    def turn_on(self):
        """Open Shortwire in the editor and switch its automation on."""
        sh(self.axe, 'button', 'home', '--udid', self.udid)
        for turn in range(30):
            if turn % 10 == 0:      # a busy Mac can drop it the first time
                sh('xcrun', 'simctl', 'openurl', self.udid, f'shortcuts://open-shortcut?name={shortwire.NAME}')
            time.sleep(.8)
            seen = self.screen()
            title = next((at for words, at in seen.items() if words.endswith('Automation is turned off')), None)
            if 'Automation' in seen:
                if not title:
                    print('automation on')
                    return
                self.tap(340, seen['Automation'][1])
            elif title:
                self.tap(211, title[1] + 78)
            elif any('When I receive a notification' in words for words in seen):       # closed box, and not switched off
                print('automation was on')
                return
            elif 'Edit' in seen:
                self.tap(*seen['Edit'])
            elif "What's New in Shortcuts" in seen and 'Continue' in seen:
                self.tap(*seen['Continue'])
        raise SystemExit('Could not switch the automation on. Look at the simulator.')

    def screen(self):
        """Words on the screen as {text: (x, y)}, in points. iOS keeps its own questions out of the accessibility tree."""
        picture = WORK / 'screen.png'
        sh('xcrun', 'simctl', 'io', self.udid, 'screenshot', picture)
        width, height = (int(n) / 3 for n in re.findall(r'pixel(?:Width|Height): (\d+)', sh('sips', '-g', 'pixelWidth', '-g', 'pixelHeight', picture)))
        lines = (line.split('\t', 2) for line in sh(self.tools / 'read_screen', picture).splitlines())
        return {words.replace('\u2019', "'"): (float(x) * width, float(y) * height) for x, y, words in lines}

    def tap(self, x, y):
        sh(self.axe, 'touch', '-x', x, '-y', y, '--down', '--up', '--delay', '0.12', '--udid', self.udid)

    def say_yes(self):
        """Press yes if iOS asks something. Returns the question."""
        seen = self.screen()
        button = next((b for b in YES if b in seen), None)
        if not button:
            return None
        x, y = seen[button]
        self.tap(x, y)
        time.sleep(.7)
        return ' '.join(words for words, at in seen.items() if y - 300 < at[1] < y - 12)[-200:] + ' -> ' + button

    def notify(self, title='shortwire'):
        push = json.dumps({'aps': {'alert': {'title': title, 'body': 'wake up'}}})
        subprocess.run(['xcrun', 'simctl', 'push', self.udid, shortwire.BARK['BundleIdentifier'], '-'], input=push, capture_output=True, text=True)


def post(url, body):
    urllib.request.urlopen(urllib.request.Request(url, body.encode(), method='POST')).read()


def job(run, args, key=KEY, age=0):
    ident, t, args = str(uuid.uuid4()), int(time.time()) - age, json.dumps(args, ensure_ascii=False)
    sig = hashlib.sha256('\n'.join([key, ident, str(t), run, args, key]).encode()).hexdigest()
    return {'v': 1, 'id': ident, 't': t, 'run': run, 'args': args, 'sig': sig}


def messages(server, topic, since):
    page = urllib.request.urlopen(f'{server}/{BASE}-{topic}/json?poll=1&since={since}').read().decode()
    lines = [json.loads(line) for line in page.splitlines()]
    # ntfy keeps a message over 4,096 bytes as a file
    return [urllib.request.urlopen(m['attachment']['url']).read().decode() if 'attachment' in m else m.get('message', '') for m in lines]


def answers(server, ident):
    """What the phone said about this job, {"ok": ...} each. An answer with a wrong signature is an error here."""
    found = []
    for message in messages(server, 'answers', int(time.time()) - 600):
        if ident in message:
            sent = json.loads(message)
            right = hashlib.sha256('\n'.join([KEY, ident, 'answer', sent['body'], KEY]).encode()).hexdigest()
            found.append(json.loads(sent['body']) if sent['sig'] == right else {'ok': False, 'error': 'THE SIGNATURE OF THIS ANSWER IS WRONG'})
    return found


def wait(phone, server, ident, seconds, again=(6, 12, *range(20, 200, 10))):
    """Wait for the answer to a job: (answer or None, seconds, what iOS asked). It repeats the notification as the
    computer does, because iOS holds an automation back for some seconds after a run that failed."""
    start, asked, again = time.time(), [], list(again)
    while time.time() - start < seconds + 5 * len(asked):
        time.sleep(.3)
        got = answers(server, ident)
        if got:
            return got[0], time.time() - start, asked
        if again and time.time() - start > again[0]:
            again.pop(0)
            phone.notify()
        question = phone.say_yes() if time.time() - start > 2 else None
        if question:
            asked.append(question)
    return None, time.time() - start, asked


def run(phone, server, sent, seconds=25):
    post(f'{server}/{BASE}-jobs', json.dumps(sent))
    phone.notify()
    return wait(phone, server, sent['id'], seconds)


def setup_line(server):
    return json.dumps({'v': 1, 'jobs': f'{server}/{BASE}-jobs/raw?poll=1&since=2m', 'answers': f'{server}/{BASE}-answers', 'key': KEY, 'wake': WAKE})


def address():
    """--ntfy URL on the command line uses a real server."""
    return sys.argv[sys.argv.index('--ntfy') + 1].rstrip('/') if '--ntfy' in sys.argv else f'http://127.0.0.1:{PORT}'


def start(shortcuts):
    """Bring up the server and the simulator with these Shortcuts."""
    server = address()
    if '--ntfy' not in sys.argv:
        threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Relay).serve_forever, daemon=True).start()
    phone = Phone()
    phone.install(shortcuts, setup_line(server))
    return server, phone


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('commands', nargs='+')
    options.add_argument('--ntfy')
    options.add_argument('--untested', action='store_true', help='also build what has not been tested yet')
    options.add_argument('--record', action='store_true')
    given = options.parse_args()
    server, phone = start(build.shortcuts(given.untested))
    good, seconds = [], 25
    for line in given.commands:
        name, *pairs = shlex.split(line)
        args = {k: json.loads(v) if re.fullmatch(r'-?\d+(\.\d+)?|true|false', v) else v for k, v in (pair.split('=', 1) for pair in pairs)}
        got, took, asked = run(phone, server, job(build.COMMANDS, {**args, 'command': name}), seconds)
        print(f'{line} | {took:.1f} s | {json.dumps(got, ensure_ascii=False) if got else "NO ANSWER"}', *(f'\n    asked: {q}' for q in asked), flush=True)
        seconds = 25 if got else 150        # after a run that failed, iOS holds the automation back
        if got and got.get('ok'):
            good.append(name)
    if given.record:
        build.record(good, 'simulator, iOS 27.0')


if __name__ == '__main__':
    main()
