#!/usr/bin/env python3
"""Check in the simulator that Shortwire refuses what it must, and runs a job once. Same needs as simulate.py.

  safety.py [--bursts | --connecting] [--ntfy URL]      only the wake-ups close together, more of them, or only the setup line
"""
import json
import sys
import time

import build
import shortwire
from pack import Pack
from shortcut import INPUT, Shortcut
import simulate


BURSTS = [0, .2, .4, .6, .8, 1]           # seconds between the wake-ups for one job


def helpers(server):
    """A Shortcut that says it ran, one that says so and then fails, one without an answer, and one that Shortwire may not touch."""
    counts, breaks = Shortcut('Shortwire Test Counts'), Shortcut('Shortwire Test Breaks')
    for one in counts, breaks:
        one.do('downloadurl', WFURL=f'{server}/{simulate.BASE}-ran', WFHTTPMethod='POST', WFHTTPBodyType='File', WFRequestVariable=one.text(INPUT))
    counts.output('{"ok":true,"answer":"ran"}')
    breaks.do('getitemfromlist', 'Item', WFInput=breaks.text('one'), WFItemSpecifier='Items in Range', WFItemRangeStart=5, WFItemRangeEnd=9)
    silent, other = Shortcut('Shortwire Test Silent'), Shortcut('Other')
    silent.do('nothing')
    other.output('{"ok":true,"answer":"ran"}')
    return [counts, breaks, silent, other, echo()]


def echo():
    """Gives a text back, several times over if asked. For answers that are hard to carry unchanged."""
    p = Pack('test', 'Test Echo', '', lambda name: True)

    @p.command('echo', 'read', '')
    def _():
        repeat = p.times(p.number('times'))
        with repeat:
            p.text(p.arg('text'))
        p.give(p.do('text.combine', 'Combined Text', text=repeat.results, WFTextSeparator='Custom', WFTextCustomSeparator=''))
    return p


HARD = {
    'quotes and backslashes': 'He said "hi", it\'s \\ and \\n and {"ok":false} and \u201csmart\u201d',
    'line breaks and tabs': 'one\ntwo\r\nthree\ttab\n\nlast',
    'letters': '\u00e6\u00f8\u00e5 \u00c6\u00d8\u00c5 \u00df \u0142 e\u0301 \u00e9 \u65e5\u672c\u8a9e \u0627\u0644\u0639\u0631\u0628\u064a\u0629',
    'emoji': '\U0001f600 \U0001f468\u200d\U0001f469\u200d\U0001f467 \U0001f1f3\U0001f1f4 \u2764\ufe0f',
    'odd characters': 'a\u2028b\u2029c\u00a0d\u200be / <b>&amp;</b> %20 $x `y` ' + chr(0xfffc),
}


def connecting(server, phone, shortcuts, expect, report):
    """The setup line: who may give it, what the phone tells the computer after that, and the list of allowed commands in it."""
    phone.install(shortcuts, simulate.setup_line(server, only='battery time'))
    told = simulate.answers(server, 'connected')
    report({'ok': True, 'answer': {'wake': simulate.WAKE}} in told, 'the phone tells how to wake it', told[-1:])
    phone.link(simulate.setup_line('http://127.0.0.1:1').replace(simulate.KEY, 'x' * 64))
    time.sleep(6)
    report('Connect this device to' not in str(phone.screen()), 'a link cannot connect a phone that is connected', '')
    expect('and it still answers', simulate.job(build.COMMANDS, {'command': 'battery'}), '"ok": true')
    expect('a command that is not in the list', simulate.job(build.COMMANDS, {'command': 'state'}), 'does not allow state')
    expect('a name that begins like one in the list', simulate.job(build.COMMANDS, {'command': 'batter'}), 'does not allow batter')
    phone.install(shortcuts, simulate.setup_line(server))


def main():
    shortcuts = [*build.shortcuts(), *helpers(simulate.address())]
    server, phone = simulate.start(shortcuts)
    battery, job, sent, wrong = {'command': 'battery'}, simulate.job, [], []

    def report(good, title, more):
        wrong.extend([] if good else [title])
        print('ok  ' if good else 'BAD ', title, '|', more, flush=True)

    def expect(title, one, part):
        phone.notify()      # the wake-up comes before the job, as it can on a phone
        simulate.post(f'{server}/{simulate.BASE}-jobs', json.dumps(one))
        sent.append((title, one['id']))
        got, _, asked = simulate.wait(phone, server, one['id'], 40)
        report(part in json.dumps(got), title, f'{json.dumps(got)} {asked or ""}')

    if '--connecting' in sys.argv:
        connecting(server, phone, shortcuts, expect, report)
        raise SystemExit(f'{len(wrong)} wrong' if wrong else 0)
    only_bursts = '--bursts' in sys.argv
    for title, words, times in [(k, v, 1) for k, v in HARD.items() if not only_bursts] + [('6,000 letters and emoji', ' \u00e6"\n\U0001f600x' * 100, 10)][:not only_bursts]:
        one = job('Shortwire Test Echo', {'command': 'echo', 'text': words, 'times': times})
        got, _, _ = simulate.run(phone, server, one, 40)
        good = got == {'ok': True, 'answer': words * times}
        report(good, f'comes back unchanged: {title}', '' if good else json.dumps(got)[:300])
    for gap in [0, 0, 0, 0, .05, .1, .2] if only_bursts else BURSTS:
        mark = f'burst {gap} {time.time():.0f}'
        one = job('Shortwire Test Counts', {'mark': mark})
        simulate.post(f'{server}/{simulate.BASE}-jobs', json.dumps(one))
        for _ in range(4):
            phone.notify()
            time.sleep(gap)
        simulate.wait(phone, server, one['id'], 40, again=())
        time.sleep(3)
        ran = sum(mark in m for m in simulate.messages(server, 'ran', one['t']))
        report(ran == 1, f'four wake-ups {gap} s apart', f'ran {ran} time(s)')
    if only_bursts:
        raise SystemExit(f'{len(wrong)} wrong' if wrong else 0)
    expect('wrong key', job(build.COMMANDS, battery, key='x' * 64), 'Wrong signature')
    expect('changed after signing', {**job(build.COMMANDS, battery), 'args': '{"command":"state"}'}, 'Wrong signature')
    expect('too old', job(build.COMMANDS, battery, age=shortwire.CLOCK_SLACK + 60), 'seconds old')
    expect('from the future', job(build.COMMANDS, battery, age=-shortwire.CLOCK_SLACK - 15), 'seconds old')
    expect('a Shortcut of the user', job('Other', {}), 'runs only Shortcuts')
    expect('a pack that is not there', job('Shortwire Nowhere', battery), 'is not on this phone')
    expect('no answer from the pack', job('Shortwire Test Silent', {}), 'without an answer')
    expect('unknown command', job(build.COMMANDS, {'command': 'nonsense'}), 'without an answer')

    broken = job('Shortwire Test Breaks', {'mark': 'broken'})
    simulate.post(f'{server}/{simulate.BASE}-jobs', json.dumps(broken))
    phone.notify()
    simulate.wait(phone, server, broken['id'], 8)
    expect('the next job after one that breaks', job(build.COMMANDS, battery), '"ok": true')
    ran = [m for m in simulate.messages(server, 'ran', broken['t']) if 'broken' in m]
    report(len(ran) == 1, 'a job that breaks is not run again', f'ran {len(ran)} time(s)')
    counts = {title: len(simulate.answers(server, ident)) for title, ident in sent}
    forged = 'wrong key', 'changed after signing'       # these may be answered again on the next wake-up
    report(all(n == 1 for title, n in counts.items() if title not in forged), 'each genuine job is answered once', counts)
    connecting(server, phone, shortcuts, expect, report)        # last: a new Shortwire has forgotten which jobs it ran
    raise SystemExit(f'{len(wrong)} wrong' if wrong else 0)


if __name__ == '__main__':
    main()
