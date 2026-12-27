# Not tested yet

The source of these commands is in `commands/`, but they are in no pack and not in the catalog. An iOS simulator has no Clock, Notes,
AirPods or phone line, and refuses some settings. To try them on a phone:

1. On a Mac signed in to iCloud: `packs/sign.sh --untested`, and add the files from `dist-shortcuts/untested/` to the phone.
2. Run each command below. Answer what iOS asks with Always Allow.
3. Add each one that worked to `tested.json` with the phone and iOS version, remove it here, and run `packs/build.py`.
