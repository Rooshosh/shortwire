# The signed Shortcuts

iPhones add only Shortcuts that Apple's own tool has signed. These are made from [`packs/`](../packs) with `packs/sign.sh`, on a Mac signed in to iCloud. The tool
sends each file to Apple and gets it back signed. The certificates inside are Apple's and name nobody.

## Check them against the source

On any Mac with Python 3, from the root of this repository:

```sh
python3 packs/check_signed.py
```

It opens each file with the certificate inside it, builds the same Shortcut from the source and compares the two, action by action. "the same" means that nothing else is in
the file. Three fields are left out of the comparison because Apple's tool writes them: its version number and two empty settings.

You can also look on the phone before you add one: on the page with "Add Shortcut", press the ··· on the picture, and iOS lists every action.

## Do not rename them

The name of the file becomes the name of the Shortcut, and Shortwire runs the other one by name. Safari calls a second download "Shortwire Commands 2": delete the first file from
Downloads, or rename the Shortcut to "Shortwire Commands" after adding it.
