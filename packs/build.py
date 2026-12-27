#!/usr/bin/env python3
"""Write the Shortcuts and catalog.json.

  build.py [--untested] [OUT]      unsigned .shortcut files in OUT (default: build/)

A command that is not in tested.json is left out of its Shortcut and of the catalog. --untested builds everything, for
trying the rest on a phone, and leaves catalog.json alone.
"""
import argparse
import json
from pathlib import Path

import shortwire
from commands import airpods, apps, audio, calendar, clock, device, display, focus, notes, places, reminders

HERE = Path(__file__).resolve().parent
TESTED, CATALOG = HERE / 'tested.json', HERE / 'catalog.json'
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


def catalog():
    known, made = tested(), packs()
    return {'v': 1, 'packs': [{'id': p.ident, 'shortcut': p.name, 'title': p.title, 'file': file_name(p)} for p in made],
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
    for shortcut in [shortwire.dispatcher(), *packs(given.untested)]:
        (given.out / file_name(shortcut)).write_bytes(shortcut.file())
        print(given.out / file_name(shortcut))
    if not given.untested:
        CATALOG.write_text(json.dumps(catalog(), ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    main()
