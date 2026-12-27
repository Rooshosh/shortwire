# On the iPhone, step by step

Seen in an iOS 27.0 simulator. What could not be tried there is marked.

## Install

1. Install **ntfy** from the App Store. Open it and press **Allow** when it asks to send notifications.
2. In ntfy press **+** and subscribe to the topic that `shortwire setup` shows. (Not tried: the simulator had a stand-in for ntfy.)
3. Open the file `Shortwire.shortcut` on the phone. (Not tried: only signed files open.)
   A page called **Configure This Shortcut** asks for the setup line. Hold a finger on the field, press **Paste**, then **Done**.
   With **Skip Setup** Shortwire does nothing but show "Shortwire is not set up".
4. **Switch the automation on. It arrives switched off.** In Shortcuts open Shortwire and press **Edit** if it is shown. The first box says
   "Automation is turned off" and "When I receive a notification from ntfy". Press the small arrow after "ntfy", then switch
   **Automation** on. Leave **Notify** off.
5. Open the file of each pack you want.
6. **Tap Shortwire Places, Shortwire Reminders and Shortwire Calendar once each in the Shortcuts app**, and answer what iOS asks. A tap without a command only looks up
   where the phone is, one reminder or one event, and shows nothing. For Places it asks two things: Allow "Shortcuts" to use your location? Press **Allow While Using App**.
   Allow "Shortwire Places" to access your current location? Press **Allow**. For the other two the simulator asked nothing; a phone may.
   Without this, the first location command waited for a question that iOS does not show, failed after two minutes, and held up all others.

## Change the setup line later

Open Shortwire in Shortcuts, press the **i** at the bottom, then **Import Questions**, **Customize Shortcut…** ("Customise" in British English), paste the new line, **Done**.
The automation stays as it was.

## What iOS asks

Other questions come the first time a command does something new. Unlock the phone, run each command you want once, and answer:

| Question | Command | Press |
|---|---|---|
| A box with a place name and an address, "Don't Allow / Allow Once / Always Allow" | distance, travel-time | Always Allow |
| Allow "Shortwire Apps" to copy to the clipboard? | clipboard.set | Allow |
| Allow "Shortwire Apps" to display notifications? | notify | Allow |
| Allow "Shortwire Apps" to open "example.org"? | url.open, once for each website | Allow |

In the simulator iOS asked nothing for Shortwire itself (its server, running another Shortcut), nor for reminders and the calendar. A phone may
ask for those too: we have not seen it on one yet. While a question waits, the command gives no answer.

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

- Is the automation still on? Adding Shortwire again switches it off.
- "Automation failed" on the phone: a command failed there. After several in a row iOS waits, up to about two minutes, before it starts Shortwire again.
- Commands a while apart take longer than those in a row. iOS starts the next run about 7 seconds after the last one ended.
- One command waits and all others with it: it may be waiting for a question iOS does not show. Tap its pack once in Shortcuts, as in step 6.
- After a restart the first command came through about 90 seconds later in the simulator. A phone has to be unlocked once first.
- "Shortwire is not set up": the setup line is missing. See above.
