# On the iPhone, step by step

Seen in an iOS 27.0 simulator. What could not be tried there is marked.

## Install

`npx shortwire setup` shows a code. Scanned with the phone it opens a page with these steps and your own setup in it.
The taps are counted for a phone that already has ntfy, without going from one app to the other.

1. **ntfy.** Install it from the App Store, open it and press **Allow** when it asks to send notifications. Press **+** and subscribe to your topic.
   (Not tried: the simulator had a stand-in for ntfy.)
2. **Copy the setup line** on the page, then **Add Shortwire**, then **Add Shortcut** in Shortcuts. 3 taps, and you see Shortwire.
3. **Edit**, then the small arrow after "ntfy", then switch **Automation** on. It arrives switched off. Leave **Notify** off. 3 taps.
4. Press the **play button** at the bottom right. Shortwire asks for the setup line: hold a finger on the field, **Paste**, **Done**, **OK**. iOS asks:
   Allow "Shortwire" to connect to your server? **Allow**. 6 taps.

   <img src="../docs/install/1-automation-off.png" width="230" alt="Shortwire in the editor, with Automation switched off"> <img src="../docs/install/2-automation-on.png" width="230" alt="The same with Automation switched on"> <img src="../docs/install/3-paste.png" width="230" alt="Shortwire asks for the setup line">

5. **The packs you want:** **Add** on the page, then **Add Shortcut**. 2 taps each.
6. **Press the play button on Shortwire Places, Shortwire Reminders and Shortwire Calendar once each**, in the list of all Shortcuts, and answer what iOS asks. Without a
   command they only look up where the phone is, one reminder or one event, and show nothing. For Places iOS asks two things: Allow "Shortcuts" to use your location?
   Press **Allow While Using App**. Allow "Shortwire Places" to access your current location? Press **Allow**. For the other two the simulator asked nothing; a phone may.
   Without this, the first location command waited for a question that iOS does not show, failed after two minutes, and held up all others.
7. On the computer run `npx shortwire doctor`. While it waits, press the play button on Shortwire and choose **Look for commands now**.
   iOS asks: Allow "Shortwire" to run another shortcut? **Allow**.

In the list of Shortcuts, only the round **play button** on a tile runs it. A tap elsewhere on the tile opens it.

### From the signed files

The same Shortcuts are in [dist-shortcuts](../dist-shortcuts), for those who want to [check them](../dist-shortcuts/README.md) first. It takes 6 taps each instead of 2: the file,
**Download**, then nothing seems to happen. Press the page menu at the left of the address bar, where a small blue arrow now shows, **Downloads**, the file,
and **Add Shortcut**.

A link of the kind `shortcuts://import-shortcut?url=…` does not work for them: iOS 27 answers "The shortcut URL provided was invalid".

## A newer version

**Delete the old one in Shortcuts first, then add the new one.** If you add it on top, iOS asks "Replace" or "Keep Both". Replace left both with the same name, and then iOS
runs neither. If that has happened, Shortwire answers "This phone has more than one Shortwire Device": delete all but the newest.

After a new version of Shortwire itself, paste the setup line again and look whether the automation is on. Both go with the old one.

A file that you download a second time is called "Shortwire Device 2", and so is the Shortcut. Delete the first one from Downloads before.

## Change the setup line later

Press the play button on Shortwire and choose **Paste a new setup line**. The automation stays as it was.

## What iOS asks

Other questions come the first time a command does something new. Unlock the phone, run each command you want once, and answer:

| Question | Command | Press |
|---|---|---|
| A box with a place name and an address, "Don't Allow / Allow Once / Always Allow" | distance, travel-time | Always Allow |
| Allow "Shortwire" to send 18 shortcuts to your server? | only when a pack is missing or there twice. No list is sent: Shortwire looked at the names to tell you so | either |
| Allow "Shortwire Apps" to copy to the clipboard? | clipboard.set | Allow |
| Allow "Shortwire Apps" to display notifications? | notify | Allow |
| Allow "Shortwire Apps" to open "example.org"? | url.open, once for each website | Allow |

In the simulator iOS asked nothing for reminders and the calendar. A phone may ask for those too: we have not seen it on one yet. While a question waits, the
command gives no answer.

Adding a pack again, for example a newer version, brings its questions back.

## What shows on the screen

Commands run without opening anything. Each wake-up is a notification from ntfy named "shortwire". `shortwire` sends it with low priority and always as the
same one, so there is no banner, and one line that is replaced each time, on the Lock Screen and in Notification Center.
`notify`, `ask`, `choose`, `app.open`, `url.open`, `home-screen` and `directions` are meant to be seen.

**Recommended:** in Settings, Apps, ntfy, Notifications, switch **Lock Screen** and **Banners** off and leave **Notification Center** on. The line is then only in
Notification Center. This is for all of ntfy, so skip it if you use ntfy for other things. Never switch **Allow Notifications** off: nothing would start.

What was tried in the simulator, each time with a phone at rest:

| ntfy's notification | Automation started | Banner |
|---|---|---|
| default settings, ordinary notification | 3 of 3 | yes |
| default settings, low priority ("passive") | 6 of 6 | no; on the Lock Screen it is listed |
| Lock Screen and Banners off | 6 of 6, and 1 of 1 passive | no |
| everything off except Allow Notifications, no sound | 2 of 2, and 1 of 1 passive | no, and nothing in Notification Center |
| Do Not Disturb on | 2 of 2, one with the screen off | no |
| **Allow Notifications off** | **0 of 1** | no |
| replaces the one before (same identifier) | 3 of 3 | not looked at |

Everything off is not recommended: we have not seen how quickly Apple delivers a push then.

**Still to see with Apple's real push:** that a passive notification starts the automation, and that one which replaces the one before starts it again.
The simulator got its notifications from the Mac, and the replacing ones from the stand-in app itself.

## If nothing happens

- Is the automation still on? A newer Shortwire arrives with it switched off.
- "Automation failed" on the phone: a command failed there. After several in a row iOS waits, up to about two minutes, before it starts Shortwire again.
- Commands a while apart take longer than those in a row. iOS starts the next run about 7 seconds after the last one ended.
- One command waits and all others with it: it may be waiting for a question iOS does not show. Press the play button on its pack once in Shortcuts, as in step 6.
- After a restart the first command came through about 90 seconds later in the simulator. A phone has to be unlocked once first.
- "Shortwire is not set up": press the play button on Shortwire and paste the setup line.
