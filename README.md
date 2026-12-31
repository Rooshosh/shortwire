# shortwire

Let your agent use your iPhone, without tapping through its screen.

![Three commands in a terminal, and the iPhone beside it: Reminders opens, "Call the dentist" appears in the list, and the question "Dinner?" comes up. Somebody picks Sushi, and the terminal prints Sushi](https://raw.githubusercontent.com/Rooshosh/shortwire/main/docs/demo.gif)

In real time, on a simulated iPhone and with a relay of its own (`shortwire serve`). Over ntfy.sh a command took seven to nine seconds on an iPad.

```console
$ npx shortwire run travel-time to="Central Station" by=Walking
$ npx shortwire run reminder.add title="Call the dentist" due="2027-01-04 09:00"
$ npx shortwire run do-not-disturb state=on until=18:30
```

Claude Code, Codex or any MCP client runs commands on a real iPhone or iPad through Apple's own Shortcuts. The phone can lie on
the table, locked or with something else on its screen. No jailbreak, no cable, no developer account, no app of ours, and no Mac.

## What it can do

56 commands, all in one Shortcut. 52 have run on an iPad with iPadOS 27.3.1, the other 3 (sound and Do Not Disturb) in Apple's simulator.

| | Reads | Changes |
|---|---|---|
| **Device** | battery, locked or not, an overview in one go, model, time, IP address, network | orientation lock |
| **Display and sound** | brightness, volume | brightness, light or dark mode, say something aloud, play a sound |
| **Focus** | which Focus is on | Do Not Disturb, also until a time |
| **Clock** | alarms, time left on the timer | timer, stopwatch, add an alarm, switch one on or off |
| **Reminders** | open ones, by title, by date | add, move, tick off, open again |
| **Calendar** | next events, by date, by title | add an event |
| **Notes** | find | new note |
| **Places** | location, weather, places nearby, travel time, distance | show the way in Maps |
| **Apps** | the open app, clipboard; ask the person a question and get the answer | open an app or a link, notification, clipboard |

`npx shortwire list` shows them all with their arguments. Sending messages, calling, deleting and paying are left out on purpose.
`npx shortwire setup --only battery,timer,alarm.add` makes a phone that runs only those. The phone itself keeps to the list.

## How it works

1. Your computer signs a job and leaves it on [ntfy.sh](https://ntfy.sh), which keeps it until the phone fetches it.
2. A quiet notification from [Bark](https://github.com/Finb/Bark), a free open-source app, starts the Shortcut **Shortwire** on the phone. iOS 27 lets a notification start a Shortcut.
3. Shortwire checks the signature, runs the command and posts a signed answer.

The answer comes from Apple's own actions and not from reading a picture of the screen, so there is no screen to misread.

## Set up

You need an iPhone or iPad with iOS 27 or later, and Node 20.3 or later on the computer.

```sh
npx shortwire setup     # shows a QR code: scan it with the phone
npx shortwire doctor    # finds the step that does not work
```

### On the phone

The code opens [a page with the steps](https://rooshosh.github.io/shortwire/), with your own setup filled in. Your key stays in the part of the link after the #, which a browser sends to nobody.
The page keeps it in the browser of the phone until you press Connect. If you never do, it is thrown away the next time the page opens after an hour.

1. Install [Bark](https://apps.apple.com/app/bark-custom-notifications/id1403753865), press **Enable** and **Allow**, then **Copy**. Press **Paste from Bark** on the page.
2. Add two Shortcuts: **Shortwire Commands** and **Shortwire**.
3. **Switch on Shortwire's automation, since it arrives switched off:** press it on its name, then the small arrow after "Bark", then **Enabled**.
4. Press **Connect Shortwire** on the page, then OK, and allow what iOS asks.

That is about twenty taps. New commands later need two or three: add Shortwire Commands again and press **Replace**.
[Every step in detail](packs/INSTALL.md), with what iOS asks and what to do if nothing happens. The files are [signed by Apple's tool, and you can check them against the source](dist-shortcuts/README.md).

### In your agent

```sh
claude mcp add shortwire -- npx -y shortwire mcp
codex mcp add shortwire -- npx -y shortwire mcp
```

Other MCP clients: command `npx`, arguments `-y shortwire mcp`. There are three tools: `list_commands`, `read_phone` and `change_phone`. Reading and
changing are apart so that you can always allow the first and be asked about the second. Agents without MCP can use [the skill](skills/shortwire/SKILL.md):
`npx skills add Rooshosh/shortwire`.

## Who can see what

- **Whoever runs the ntfy server can read what your agent asks and what the phone answers**, your location and reminders included. They cannot
  give commands or make up answers, because both are signed with a key that only your computer and phone have.
- To keep it to yourself, run `npx shortwire serve` on your computer, with an address that the phone reaches, for example through Tailscale. Or [run your own ntfy](https://docs.ntfy.sh/install/).
- Bark's server, api.day.app, only learns when your agent uses the phone, and never what for. It can be [your own](https://bark.day.app/#/en-us/deploy) too.
- **An agent can be fooled.** A web page or an email can contain text that tells it to do something with your phone. So have your client ask you before
  `change_phone`, and allow only the commands you want used, with `setup --only`. `url.open` can open any link, and `location` tells where you are.
- The setup line is a key to your phone. If somebody has seen it, run `npx shortwire setup --new` and paste the new one. Your server and the list of allowed commands stay as they were.

## Limits

- ntfy.sh allows 250 messages a day from one address, which is about 125 commands. Your own ntfy server or `shortwire serve` has more room.
- **It is not instant.** On an iPad a command after a pause took about nine seconds: four until the notification had started the Shortcut, the rest to fetch, run and answer. After an answer
  the phone listens for about 45 seconds, and a command in that time took about seven.
- **Locked, it works too:** with the screen off an iPad read its battery and the time. Opening an app, a link or Maps needs an unlocked phone, and which other commands do is not known yet.
- Every wake-up leaves one line in Notification Center, replaced each time.
- `reminder.add` and `event.add` answer with what is really on the phone afterwards: title, time and list or calendar. The other changes answer `done`.
- An action that fails in a Shortcut ends it without an answer. shortwire then says that the command may have run, and does not guess.
- **A change is not made twice by asking again.** Each job has an ID that the phone remembers. If a change got no answer and the same one is asked for within ten minutes,
  shortwire sends the same job, so the phone runs it only if it has not yet, and an answer that was late is still found. Only if that gets no answer either is the next one a new job.
- **It cannot use an app that has no Shortcuts actions.** For that you need a tool that sees and taps the screen, such as
  [phonedriver](https://github.com/hridaya423/phonedriver), [agent-iphone](https://github.com/minpeter/agent-iphone) or
  [esp32-iphone-agent](https://github.com/onehumanbeing/esp32-iphone-agent). They can do more. shortwire needs nothing plugged in and leaves the screen alone.

## Make your own command

Commands are short Python functions that write a Shortcut: see [packs/](packs/README.md). A command is listed only when it has run, and
[the catalog](packs/catalog.json) says where. [More commands](packs/UNTESTED.md) are written and wait for somebody to try them on a phone: reading a
note and adding to it, setting the volume, music, AirPods, flashlight. A report that one works, or does not, is very welcome.

[How it is built and why](DESIGN.md). MIT licence.
