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

## AirPods

- `airpods`: no AirPods; look first whether the phone asks which ones when the pack is added

## Focus

- `focus.set`: Personal, Work and Sleep are not set up there; an unknown one ends the run

## Also to look at on a phone

- **Starts by push, many of them:** how many of ten arrive when they are five minutes apart, from a locked phone, and with Lock Screen and Banners off. On the iPad 3 of 5 cold starts worked in ntfy's
  good minutes; the other two came after ntfy.sh's limit for one topic was used up.
- A phone that is locked: `app.open`, `url.open`, `home-screen` and `directions` should answer that it is.
- `setup --only`: that the phone refuses a command that is not in the list. Built and tested here, not yet seen on a device.
- The last change of both files (a longer look for commands, no question about "output 1 location") was made after the iPad was handed back.
