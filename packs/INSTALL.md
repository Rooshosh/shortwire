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

## Change the setup line later

Open Shortwire in Shortcuts, press the **i** at the bottom, then **Import Questions**, **Customize Shortcut…** ("Customise" in British English), paste the new line, **Done**.
The automation stays as it was.

## What iOS asks

iOS asks the first time a pack does something new. Unlock the phone and run each command you want once, then answer:

| Question | Command | Press |
|---|---|---|
| Allow "Shortwire Places" to access your current location? | location, weather, places | Allow |
| A box with a place name and an address, "Don't Allow / Allow Once / Always Allow" | distance, travel-time | Always Allow |
| Allow "Shortwire Apps" to copy to the clipboard? | clipboard.set | Allow |
| Allow "Shortwire Apps" to display notifications? | notify | Allow |
| Allow "Shortwire Apps" to open "example.org"? | url.open, once for each website | Allow |

In the simulator iOS asked nothing for Shortwire itself (its server, running another Shortcut), nor for reminders and the calendar. A phone may
ask for those too: we have not seen it on one yet. While a question waits, the command gives no answer.

Adding a pack again, for example a newer version, brings its questions back.

## What shows on the screen

Commands run without opening anything, but each wake-up is an ordinary ntfy notification, "shortwire", with a banner and a line in Notification Center.
`notify`, `ask`, `choose`, `app.open`, `url.open`, `home-screen` and `directions` are meant to be seen.

## If nothing happens

- Is the automation still on? Adding Shortwire again switches it off.
- "Automation failed" on the phone: a command failed there. After several in a row iOS waits, up to about two minutes, before it starts Shortwire again.
- After a restart the first command came through about 90 seconds later in the simulator. A phone has to be unlocked once first.
- "Shortwire is not set up": the setup line is missing. See above.
