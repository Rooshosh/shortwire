# The phone side

`shortcut.py` writes a Shortcut from Python. `shortwire.py` is the Shortcut named Shortwire, which gets jobs, checks them and
runs commands. Each file in `commands/` is a pack: commands that belong together. `build.py` puts them all in the Shortcut Shortwire Commands, and writes `catalog.json`.

```sh
python3 packs/build.py                          # unsigned files in build/, and catalog.json
python3 -m unittest discover packs              # no Mac needed
packs/sign.sh                                   # on a Mac signed in to iCloud: build and sign into dist-shortcuts/
python3 packs/simulate.py "battery" "brightness.set level=40"    # on a Mac with Xcode 27: run commands in a simulator
python3 packs/check_signed.py                    # on a Mac: are the signed files what the source gives?
python3 packs/safety.py                         # the same way: wrong keys, old jobs, two wake-ups for one job
```

An iPhone adds only signed files. Do not rename them: the file name becomes the name of the Shortcut, and Shortwire runs Shortwire Commands by name.

- **A new command:** add it to a file in `commands/`, run it with `simulate.py --untested --record`, run `build.py`. Only what is
  in `tested.json` gets into the Shortcut and the catalog. `UNTESTED.md` lists the rest.
- **A command counts as tested only when the Shortcut with it was also added as a signed file**, by hand, in a simulator or on a phone. iOS refuses some actions in shared
  Shortcuts, and `simulate.py` does not notice. `REFUSED` in `test_packs.py` has the ones we know.
- **iOS remembers "Always Allow" for one action.** Each action's id comes from the command it is in, so an edit
  in one command does not bring back questions about another. Renaming a command does.
- **A failed action ends the whole run and shows a notification.** Shortcuts cannot catch it. So check first, and answer with `p.fail`.
- **Put dates and numbers in answers with `.iso()`, `number()` and `truth()`.** Plain text follows the language of the phone.
