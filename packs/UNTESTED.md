# Not tested yet

The source of these commands is in `commands/`, but they are in no pack and not in the catalog. An iOS simulator has no Clock, Notes,
AirPods or phone line, and refuses some settings. To try them on a phone:

1. On a Mac signed in to iCloud: `packs/sign.sh --untested`, and add the files from `dist-shortcuts/untested/` to the phone.
2. Run each command below. Answer what iOS asks with Always Allow.
3. Add each one that worked to `tested.json` with the phone and iOS version, remove it here, and run `packs/build.py`.

## Shortwire Device

- `network`: Wi-Fi details give an error
- `low-power`: "There was a problem setting Low Power Mode"
- `vibrate`: "not compatible with this iPhone"

## Shortwire Display

- `brightness`: always 0
- `brightness.set`: "There was a problem setting the brightness"
- `night-shift`: "This display does not support Night Shift"
- `true-tone`: an error
- `always-on`: on worked, off never came back
- `flashlight`: "does not have a flashlight"

## Shortwire Audio

- `volume`: always 0
- `volume.set`: ran, but the volume cannot be read back
- `volume.ringtone`: not run
- `volume.alarm`: not run
- `playing`: ran with nothing playing
- `play`: ran with nothing playing
- `play.next`: not run with music
- `play.previous`: not run with music
- `play.seek`: not run
- `music.play`: no Music app to check with

## Shortwire AirPods

- `airpods`: no AirPods; look first whether the phone asks which ones when the pack is added

## Shortwire Focus

- `focus.set`: Personal, Work and Sleep are not set up there; an unknown one ends the run

## Shortwire Clock (the simulator has no Clock app)

- `timer`
- `timer.left`
- `timer.pause`
- `timer.resume`
- `timer.cancel`
- `stopwatch.start`
- `stopwatch.stop`
- `stopwatch.reset`
- `alarms`
- `alarm.add`
- `alarm.switch`

## Shortwire Notes (the simulator has no Notes app)

- `notes.find`
- `note.read`
- `note.add`
- `note.append`

## Also to look at on a phone

- The whole way with the real ntfy app, from a locked phone in a pocket. The stand-in in the simulator received its notifications from the Mac.
- Adding the signed files: what iOS shows, and whether the automation arrives switched off as it did here.
- **With Apple's real push:** that a quiet ("passive") notification starts the automation, that one which replaces the one before starts it again, and how long
  each takes, also with Lock Screen and Banners off.
- What iOS asks when Shortwire Places, Reminders and Calendar are tapped once.
- What iOS asks for Shortwire itself. The simulator asked nothing.
- A locked phone. The simulator has no passcode and always says it is unlocked. `app.open`, `url.open`, `home-screen` and `directions` should
  answer that the phone is locked.
- Values that a simulator does not have: battery level, brightness and volume in `state`.
