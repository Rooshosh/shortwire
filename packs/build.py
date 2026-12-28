#!/usr/bin/env python3
"""Write the Shortcuts and catalog.json.

  build.py [--untested] [OUT]      unsigned .shortcut files in OUT (default: build/)

A command that is not in tested.json is left out of the Shortcut and of the catalog. --untested builds everything, for
trying the rest on a phone, and leaves catalog.json alone.
"""
import argparse
import json
from pathlib import Path

import shortwire
from pack import Pack
from shortcut import Shortcut
from commands import airpods, apps, audio, calendar, clock, device, display, focus, notes, places, reminders

HERE = Path(__file__).resolve().parent
TESTED, CATALOG = HERE / 'tested.json', HERE / 'catalog.json'
COMMANDS = 'Shortwire Commands'
START = len(Pack('', '', '', None).actions)
PACKS = [device, display, audio, airpods, focus, clock, reminders, calendar, notes, places, apps]


def tested():
    return json.loads(TESTED.read_text())


def record(names, where):
    """Note where these commands have run."""
    known = tested()
    for name in names:
        known[name] = sorted({*known.get(name, []), where})
    TESTED.write_text(json.dumps(dict(sorted(known.items())), indent=1) + '\n')


def packs(untested=False):
    known = tested()
    made = [module.make(lambda name: untested or name in known) for module in PACKS]
    return [pack for pack in made if pack.commands]


def together(packs):
    """One Shortcut with the commands of all packs: a person adds two Shortcuts and not nine. It is not part of Shortwire itself, because
    a new version of that has to be set up again, and commands are what changes."""
    whole = Shortcut(COMMANDS)
    for pack in packs:
        skip = START if whole.actions else 0        # reading the arguments once is enough
        whole.questions += [{**q, 'ActionIndex': q['ActionIndex'] + len(whole.actions) - skip} for q in pack.questions]
        whole.actions += pack.actions[skip:]
    whole.do('exit')        # or iOS asks a person who pressed play whether it may "output 1 location"
    return whole


def shortcuts(untested=False):
    """What a person adds."""
    return [shortwire.dispatcher(), together(packs(untested))]


def catalog():
    known, made = tested(), packs()
    return {'v': 1, 'shortcut': COMMANDS, 'packs': [{'id': p.ident, 'title': p.title} for p in made],
            'commands': [{**c, 'tested': known[c['name']]} for p in made for c in p.commands]}


def file_name(shortcut):
    # The app names a new Shortcut after its file.
    return f'{shortcut.name}.shortcut'


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('out', nargs='?', default=str(HERE.parent / 'build'), type=Path)
    options.add_argument('--untested', action='store_true')
    given = options.parse_args()
    given.out.mkdir(parents=True, exist_ok=True)
    for shortcut in shortcuts(given.untested):
        (given.out / file_name(shortcut)).write_bytes(shortcut.file())
        print(given.out / file_name(shortcut))
    if not given.untested:
        CATALOG.write_text(json.dumps(catalog(), ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    main()
