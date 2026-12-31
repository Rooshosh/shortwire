# On the iPhone, step by step

Tried on an iPad with iPadOS 27.3.1 on 28, 29 and 31 December 2026. What was seen only in an iOS 27.0 simulator says so.

## Install

`npx shortwire setup` shows a code. Scanned with the phone it opens a page with these steps and your own setup in it.

1. **Bark.** Install it from the App Store and open it. Press **Enable**, then **Allow**. Critical alerts: **Don't Allow**, they are not needed. Press **Copy** under the example.
   Back on the page: **Paste from Bark**, then **Paste**. It shows the address it found.
2. **Add Shortwire Commands**, then **Add Shortcut**. Back to the page: **Add Shortwire**, then **Add Shortcut**. 4 taps, and you see the list of your Shortcuts.
3. Press **Shortwire** on its name, not on the play button, and it opens. The small arrow after "Bark", then switch **Enabled** on (iOS 27.0 calls it **Automation**, and there you press **Edit** first). It arrives switched off. Leave **Notify** off. 3 taps.

   <img src="../docs/install/1-automation-off.png" width="230" alt="Shortwire in the editor, with Automation switched off"> <img src="../docs/install/2-automation-on.png" width="230" alt="The same with Automation switched on">

4. **Connect Shortwire** on the page. Connect this device to your computer? **OK**. Allow "Shortwire" to connect to your server? **Allow**. 3 taps.
5. **Answer now** on the page, if your agent should use your location, calendar or reminders. iOS asks about the location only while somebody is looking. Without this, the first
   location command waited for a question that did not show, failed after two minutes, and held up all others (simulator).
6. On the computer: `npx shortwire doctor`. iOS asks once: Allow "Shortwire" to run another shortcut? **Allow**.

**Without the page's Connect button:** copy the setup line, press the play button on Shortwire, tap the field, **Paste**, **Done**, **OK**.

In the list of Shortcuts, only the round **play button** on a tile runs it. A tap elsewhere on the tile opens it.

### From the signed files

The same Shortcuts are in [dist-shortcuts](../dist-shortcuts), for those who want to [check them](../dist-shortcuts/README.md) first. It takes 6 taps each instead of 2: the file,
**Download**, then nothing seems to happen. Press the page menu at the left of the address bar, where a small blue arrow now shows, **Downloads**, the file,
and **Add Shortcut**.

A link of the kind `shortcuts://import-shortcut?url=…` does not work for them: iOS 27 answers "The shortcut URL provided was invalid".

## A newer version

**Shortwire Commands:** add it again and press **Replace**. The new one takes its place, and the old one stays as "Shortwire Commands 2": delete that one. In iOS 27.0 (simulator) both
kept the same name, and then iOS runs neither. Shortwire then answers "This phone has more than one Shortwire Commands": delete all but the newest.

**Shortwire:** delete the old one first. Its setup line and its automation go with it, so do steps 3 and 4 again.

A file that you download a second time is called "Shortwire Commands 2", and so is the Shortcut. Delete the first one from Downloads before. The buttons on the page do not have this problem.

## Change the setup line later

Press the play button on Shortwire and choose **Paste a new setup line**. The automation stays as it was.

## What iOS asks

Other questions come the first time a command does something new. Unlock the phone, run each command you want once, and answer:

| Question | Command | Press |
|---|---|---|
| A box with a place name and an address, "Don't Allow / Allow Once / Always Allow" | distance, travel-time | Always Allow |
| Allow "Shortwire" to send 18 shortcuts to your server? | only when Shortwire Commands is missing or there twice. No list is sent: Shortwire looked at the names to tell you so | either |
| Allow "Shortwire Commands" to copy to the clipboard? | clipboard.set | Allow |
| Allow "Shortwire Commands" to display notifications? | notify | Allow |
| Allow "Shortwire Commands" to open "example.org"? | url.open, once for each website | Allow |
| Allow "Shortwire" to send 1 Clock item to your server? The same for Settings, Notes, network information and others | the first command that reads such a thing. Adding a reminder or an event reads it back, so it counts too | Always Allow |

These questions also show when a notification started the command. While one waits, that command gives no answer and the others wait behind it.

Adding Shortwire Commands again brings its questions back.

## What shows on the screen

Commands run without opening anything. Each wake-up is a notification from Bark named "shortwire". `shortwire` sends it as a passive one and always as the
same one, so there is no banner, and one line that is replaced each time, on the Lock Screen and in Notification Center.
`notify`, `ask`, `choose`, `app.open`, `url.open`, `home-screen` and `directions` are meant to be seen.

**Recommended:** in Settings, Apps, Bark, Notifications, switch **Lock Screen** and **Banners** off and leave **Notification Center** on. The line is then only in
Notification Center. This is for all of Bark, so skip it if you use Bark for other things. Never switch **Allow Notifications** off: nothing would start.

What was tried in the simulator, each time with a phone at rest:

| The notification (from a stand-in app) | Automation started | Banner |
|---|---|---|
| default settings, ordinary notification | 3 of 3 | yes |
| default settings, low priority ("passive") | 6 of 6 | no; on the Lock Screen it is listed |
| Lock Screen and Banners off | 6 of 6, and 1 of 1 passive | no |
| everything off except Allow Notifications, no sound | 2 of 2, and 1 of 1 passive | no, and nothing in Notification Center |
| Do Not Disturb on | 2 of 2, one with the screen off | no |
| **Allow Notifications off** | **0 of 1** | no |
| replaces the one before (same identifier) | 3 of 3 | not looked at |

Everything off is not recommended: we have not seen how quickly Apple delivers a push then.

**With Bark itself, on an iPad** (iPadOS 27.3.1, 29 December 2026): 8 of 8 starts from rest gave an answer, in 8 to 9 seconds. For 7 of them the device's log shows that the run began about 4 seconds after the
command; it missed the start of the other. Another app was in front, a Focus was on, and nothing showed on the screen in the picture taken during a start. Not yet tried: Bark's own notification settings changed.

**Locked, with the screen off**, the same iPad answered 4 of 4 starts from rest, in 7 to 12 seconds, and stayed locked. `battery` and `time` ran; `url.open` answered that the phone is locked. The first try of a new command is
better with the phone in hand, because iOS may ask something.

## If nothing happens

- Is the automation still on? A newer Shortwire arrives with it switched off.
- "Automation failed" on the phone: a command failed there. After several in a row iOS waits, up to about two minutes, before it starts Shortwire again.
- Commands a while apart take longer than those in a row, about nine seconds instead of seven. iOS starts the next run some seconds after the last one ended.
- One command waits and all others with it: it may be waiting for a question iOS does not show. Press **Answer now** on the page, or the play button on Shortwire Commands.
- Bark's notification arrives, the automation is on, and still nothing starts: delete Bark and Shortwire, and do the steps again with the code that `npx shortwire setup` shows. Bark has a new address then, and
  the computer learns it when you press Connect. In a simulator iOS once kept one installation of an app
  out of what automations see, for good; a new installation was fine.
- After a restart the first command came through about 90 seconds later in the simulator. A phone has to be unlocked once first.
- "Shortwire is not set up": press **Connect Shortwire** on the page.
