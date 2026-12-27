#!/usr/bin/env python3
"""Check in the simulator that Shortwire refuses what it must, and runs a job once. Same needs as simulate.py.

  safety.py [--ntfy URL]
"""
import json

import build
import shortwire
from shortcut import INPUT, Shortcut, text
import simulate


def helpers(server):
    """A Shortcut that says it ran and then fails, one that gives no answer, and one that Shortwire may not touch."""
    breaks = Shortcut('Shortwire Test Breaks')
    breaks.do('downloadurl', WFURL=f'{server}/{simulate.BASE}-ran', WFHTTPMethod='POST', WFHTTPBodyType='File', WFRequestVariable=breaks.text('ran', INPUT))
    breaks.do('getitemfromlist', 'Item', WFInput=breaks.text('one'), WFItemSpecifier='Items in Range', WFItemRangeStart=5, WFItemRangeEnd=9)
    silent, other = Shortcut('Shortwire Test Silent'), Shortcut('Other')
    silent.do('nothing')
    other.output(text('{"v":1,"ok":true,"answer":"ran"}'))
    return [breaks, silent, other]


def main():
    server, phone = simulate.start([*build.packs(untested=True), *helpers(simulate.address())])
    battery, job, sent, wrong = {'command': 'battery'}, simulate.job, [], []

    def report(good, title, more):
        wrong.extend([] if good else [title])
        print('ok  ' if good else 'BAD ', title, '|', more, flush=True)

    def expect(title, one, part, wakes=1):
        for turn in range(wakes):       # the first wake-up comes before the job, as it can on a phone
            phone.notify()
            if turn == 0:
                simulate.post(f'{server}/{simulate.BASE}-jobs', json.dumps(one))
        sent.append((title, one['id']))
        got, _, asked = simulate.wait(phone, server, one['id'], 20)
        report(part in json.dumps(got), title, f'{json.dumps(got)} {asked or ""}')

    expect('three wake-ups', job('Shortwire Device', battery), '"ok": true', wakes=3)
    expect('wrong key', job('Shortwire Device', battery, key='x' * 64), 'Wrong signature')
    expect('changed after signing', {**job('Shortwire Device', battery), 'args': '{"command":"state"}'}, 'Wrong signature')
    expect('too old', job('Shortwire Device', battery, age=shortwire.CLOCK_SLACK + 60), 'seconds old')
    expect('from the future', job('Shortwire Device', battery, age=-shortwire.CLOCK_SLACK - 15), 'seconds old')
    expect('a Shortcut of the user', job('Other', {}), 'runs only Shortcuts')
    expect('a pack that is not there', job('Shortwire Nowhere', battery), 'is not on this phone')
    expect('no answer from the pack', job('Shortwire Test Silent', {}), 'without an answer')
    expect('unknown command', job('Shortwire Device', {'command': 'nonsense'}), 'without an answer')

    broken = job('Shortwire Test Breaks', {})
    simulate.post(f'{server}/{simulate.BASE}-jobs', json.dumps(broken))
    phone.notify()
    simulate.wait(phone, server, broken['id'], 8)
    expect('the next job after one that breaks', job('Shortwire Device', battery), '"ok": true')
    ran = simulate.messages(server, 'ran', broken['t'])
    report(len(ran) == 1, 'a job that breaks is not run again', f'ran {len(ran)} time(s)')
    counts = {title: len(simulate.answers(server, ident)) for title, ident in sent}
    forged = 'wrong key', 'changed after signing'       # these may be answered again on the next wake-up
    report(all(n == 1 for title, n in counts.items() if title not in forged), 'each genuine job is answered once', counts)
    raise SystemExit(f'{len(wrong)} wrong' if wrong else 0)


if __name__ == '__main__':
    main()
