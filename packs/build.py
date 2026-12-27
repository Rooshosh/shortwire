#!/usr/bin/env python3
"""Write the Shortcuts and catalog.json.

  build.py [--untested] [OUT]      unsigned .shortcut files in OUT (default: build/)
"""
import json
from pathlib import Path
import sys

import device
import shortwire

HERE = Path(__file__).resolve().parent
TESTED = HERE / 'tested.json'
PACKS = [device]


def tested():
    return json.loads(TESTED.read_text()) if TESTED.exists() else {}


def packs(untested=False):
    known = tested()
    made = [module.make(lambda name: untested or name in known) for module in PACKS]
    return [pack for pack in made if pack.commands]
