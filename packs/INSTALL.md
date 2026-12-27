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

Open Shortwire in Shortcuts, press the **i** at the bottom, then **Import Questions**, **Customise Shortcut…**, paste the new line, **Done**.
The automation stays as it was.

