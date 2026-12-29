# Not tested yet

The source of these commands is in `commands/`, but they are not in the Shortcut and not in the catalog. An iOS simulator has no AirPods or phone line,
and refuses some settings. To try them on a phone:

1. On a Mac signed in to iCloud: `packs/sign.sh --untested`, and add the two files from `dist-shortcuts/untested/` to the phone.
2. Run each command below. Answer what iOS asks with Always Allow.
3. Add each one that worked to `tested.json` with the phone and iOS version, remove it here, and run `packs/build.py`.

## Device

- `low-power`: "There was a problem setting Low Power Mode"
- `vibrate`: "not compatible with this iPhone"

## Display

- `night-shift`: "This display does not support Night Shift"
- `true-tone`: an error
- `always-on`: on worked, off never came back
- `flashlight`: "does not have a flashlight"

## Audio

- `volume.set`: ran, but the volume cannot be read back
- `volume.ringtone`: not run
- `volume.alarm`: not run
- `playing`: ran with nothing playing
- `play`: ran with nothing playing
- `play.next`: not run with music
- `play.previous`: not run with music
- `play.seek`: not run

## Notes

Both were in 0.1.0 and 0.1.1 and were taken out: asked for a title that does not exist, Find gave the newest note instead. Now the Shortcut compares every title itself. Before they come back, on a phone where
nothing can be lost: a title that does not exist while another note is the newest, one that is the beginning of another title, and one that two notes have.

- `note.read`: changed since it was tested
- `note.append`: changed since it was tested

## AirPods

- `airpods`: no AirPods; look first whether the phone asks which ones when the pack is added

## Focus

- `focus.set`: Personal, Work and Sleep are not set up there; an unknown one ends the run

## Also to look at on a phone

- **Starts by Bark's push from a locked phone**, over a whole day, and with Lock Screen and Banners off for Bark. On an unlocked iPad 8 of 8 worked.
- A phone that is locked: `app.open`, `url.open`, `home-screen` and `directions` should answer that it is.
- That the page still has the setup when Safari has dropped the tab. Tried in Chromium, after it failed on the iPad.
