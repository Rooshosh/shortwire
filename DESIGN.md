# shortwire: design

**Let your agent use your iPhone, without tapping through its screen.** Claude Code, Codex or any MCP client runs commands on a real
iPhone or iPad through Apple's own Shortcuts: set an alarm, read the battery, find a reminder, turn on Do Not Disturb.
The phone can have something else on its screen, or be locked. No jailbreak, no Mac, no cable, no developer account.

Screen-driving tools (phonedriver, agent-iphone) tap what a person would tap. They can do things shortwire cannot. We say so.

## How a command travels

1. The computer writes a job to the relay and sends a wake-up with Bark (https://github.com/Finb/Bark, open source, free iPhone app).
2. Bark's notification starts the Shortcut **Shortwire** (iOS 27 automation "when I get a notification", app Bark, title "shortwire").
3. Shortwire fetches the job, checks its signature, runs the Shortcut **Shortwire Commands** by name with the arguments, and posts the answer.
4. After an answer it looks for a follow-up for about 45 s, so several commands need one wake-up.

## The channel: two ways, same words

- **ntfy** (default, nothing to run): jobs in topic `<topic>-jobs`, answers in `<topic>-answers`. `<topic>` is `sw-` and 32 random hex characters. Nobody needs the ntfy app. Whoever runs the server can read jobs and answers: say this plainly, at setup and in the README.
- **own relay**: `shortwire serve` keeps jobs and answers on the user's own computer (Tailscale or an HTTPS address). It does the small part of ntfy that is needed, for the topics
  `jobs` and `answers`, so the phone and the computer do the same in both cases. Every request needs `X-Shortwire-Key`. Only the notification goes another way, through Bark.

The phone gets everything from one line, which the install page hands over:
`{"v":1,"jobs":"https://ntfy.sh/<topic>-jobs/raw?poll=1&since=2m","answers":"https://ntfy.sh/<topic>-answers","key":"…","relay_key":"…","only":"…","wake":"…"}`. It uses both addresses as they are.
It has to be `/raw` (`text/plain`, one job a line) and not `/json`: Shortcuts takes ntfy's `application/x-ndjson` for a file and hands over its name, "json", instead of the text.
Seen on iOS 27.0. An own relay must do the same.

ntfy.sh gives each address 60 requests and then one every five seconds, 250 messages a day, and 4,096 bytes a message (longer ones become a file). So the computer waits over one
open connection, a command costs two or three messages, and a job that is too long is refused before it is sent.

A job on ntfy.sh can be fetched only about 1.3 s after it was sent (5 of 5 tries), although an open connection gets it at once. A phone that wakes faster than that finds nothing on
its first look. So Shortwire waits 1, 2, 3 and up to 8 s between nine looks, about 45 s in all (seen on an iPad), and starts over after each job. The computer remembers when the phone last answered
(a file next to the settings), and within 30 s of that sends no wake-up unless nothing comes for 10 s.

## Waking the phone

A Shortcut cannot wait for the network in the background, so something has to start it, and that is a notification. The first version used the ntfy app. ntfy.sh sends to iPhones through topics of Google's
Firebase, which fail for part of every hour, and gives a free topic about ten in one go and then ten an hour ([ntfy #2249](https://github.com/binwiederhier/ntfy/issues/2249), still so on 29 December 2026). On an iPad
3 of 5 cold starts worked. That is too few for an agent that works for an hour.

**Bark** sends to Apple directly and does [not limit normal use](https://github.com/Finb/Bark/blob/master/docs/en-us/faq.md). It makes its address, `https://api.day.app/<key>`, on the phone, so the computer cannot know it before.
The install page takes it from the clipboard and adds it to the setup line as `wake`. When a person has connected Shortwire, it sends the address to the computer as an answer with the id `connected`, signed like
every other. `shortwire setup` waits for it. The wake-up is `level: passive` (no banner), with a fixed `id` (each replaces the last) and `isArchive: 0` (nothing in Bark's history).

## What iOS does

- **The automation arrives switched off.** The person switches it on once, in the editor. Changing the setup line leaves it on; adding the Shortcut again does not.
- **The page can hand the setup line over.** `shortcuts://run-shortcut?name=Shortwire&input=text&text=…` starts Shortwire with it as input, so nothing is copied or pasted.
  Any page, or a notification, could do the same with a line of its own. So this works only while Shortwire has no line, and only after a person has pressed OK. On a phone
  that is set up it changes nothing (tried on an iPad).
- **Shortwire asks for the setup line itself, when a person presses its play button.** A Shortcut can also ask while it is being added. On that page "Add Shortcut" did nothing once the
  answer was filled in (iOS 27.0 simulator, a signed file). A notification hands itself to the run as input and the play button hands over nothing, so only a person is ever asked. Woken without a setup
  line, Shortwire shows "Shortwire is not set up" and ends.
- **The setup line, with the key, is in what Shortcuts stores for Shortwire.** Another Shortcut that asked for it by name got nothing, in either way Shortcuts offers. Whoever holds
  the unlocked phone can open Shortwire, change it and read it. Deleting Shortwire, or replacing it by a new version, takes the line with it: paste it again.
- **A failed action ends the run and shows a notification, and no answer comes.** Nothing in a Shortcut can catch it. A pack therefore checks what it can first.
- **Every wake-up starts a run of its own, also while another is going.** With two wake-ups close together one job ran twice. Now each run writes down a number, waits a
  second and stops as soon as another number is there: only the newest run takes jobs. It adds a second to the first command, and none to those that follow while it looks.
- **Replace keeps the old one too.** Adding a Shortcut that is there makes iOS ask "Replace" or "Keep Both". After Replace the new one had the name and the old one was called
  "… 2" (iPadOS 27.3.1, iCloud link). In the iOS 27.0 simulator both kept the same name, and run by name iOS then finds neither. Shortwire sees that and answers which one to delete.
- **Only iCloud links open Shortcuts straight from a web page.** `shortcuts://import-shortcut?url=` refuses every other address without asking for it.
- **A shared Shortcut may contain only actions that iOS allows in one.** With any other it says "This shortcut can't be imported because it contains features not supported on
  this device", and the log names the action. Finding reminder lists and playing music by name are refused, so neither is a command. Every signed file has to be added once by hand.
- **iOS keeps every wake-up that comes during a run, and starts a run for each of them afterwards**, about 5 s after the one before (iPad, Bark; in the simulator about 7 s). A job that comes while a run is
  still looking is taken by that run, so these later runs have nothing to do. They used to look for 45 s each, one after another, for minutes after the last command. Now a run that has answered nothing stops
  after four looks, about 10 s. The computer sends its second wake-up only after 13 s, because an answer usually takes about ten.
- **An answer does not show that a wake-up worked.** On 29 December 2026 eight commands, each a minute after the last, were all answered by a run that such a held wake-up had started before. To test a cold start,
  wait until the device's log shows no request for a while, and then see that the run began after the command was sent.
- **A quiet notification starts the automation too**: "passive", and with the same collapse id each time, so each replaces the one before. Seen with Bark on an iPad.
- **iOS asks whether the Shortcuts app may use the location only while that app is open.** Started by a notification the command hung for 129 s, failed, and every wake-up waited behind
  it. So a pack that needs such a permission asks for it when a person presses its play button, and doing that once is a step of the installation.
- **The automation does not see the notification itself but a stream that iOS writes** (`Notification.Delivery` in Biome). In a simulator one installation of an app was left out of it: its notifications showed
  and started nothing, and a new installation cured it. `xcrun simctl spawn … log stream` shows "Biome trigger fired" and `runSource: trigger` for a real start. Check that and not only that an answer came: a run
  that is still listening answers too.
- **After failed runs in a row iOS holds the automation back**, first for seconds, then up to about two minutes. Wake-ups in that time do nothing. Seen in the simulator.
- **"Is" in a Find action may not hold.** Notes ignores it: asked for a title, it gave the notes changed last, also when a note had that title, and a command wrote into one (iOS 27.3.1, 28 December 2026).
  "Contains" there is a search for words, in titles and text, and one "!" in it finds nothing. So a command that acts on
  one thing, or shows it, compares the title once more itself.
- **So a job without an answer may still run, as long as it is not older than 120 s.** The computer has to say so, and not that nothing happened.
- **Each job is remembered as soon as its signature is good**, before it runs. Several wake-ups run it once, and one that failed is not tried again.
- **A repeated change is the same job.** Whoever gets no answer asks again, and a new id would add a reminder twice. So the computer keeps id and time of a change without an answer for ten minutes (a hash
  of the arguments, not the words), sends the same id again, and first looks for an answer that came late. After a second silence it lets go, because a job that failed on the phone would never run again.
  A reader on Reddit pointed out the gap on 30 December 2026.

## Messages (JSON)

Job: `{"v":1,"id":"<uuid>","t":<unix seconds>,"run":"Shortwire Audio","args":"<JSON text, always with \"command\">","sig":"<hex>"}`
`sig` = SHA-256 hex of the UTF-8 text `key + "\n" + id + "\n" + t + "\n" + run + "\n" + args + "\n" + key`. (Shortcuts has a SHA-256 action and no HMAC; the key on both
sides avoids length extension.) `args` is signed as the exact text. The phone refuses a wrong `sig`, a `t` more than 120 s away, and an `id` it has just run.
Answer: `{"v":1,"id":"<same>","body":"<JSON text>","sig":"<hex>"}`, where `body` is `{"ok":true,"answer":<any JSON or text>}` or `{"ok":false,"error":"…"}`, and
`sig` = SHA-256 hex of `key + "\n" + id + "\n" + "answer" + "\n" + body + "\n" + key`, over the exact text of `body`. Without it, whoever runs the relay could make up what the phone
said, and an agent would believe it. The computer takes an answer only for an id it is waiting for, and only with the right `sig`. One with a wrong `sig` is passed over, and named if
nothing better comes in time: it usually means that phone and computer have different keys.

## Two Shortcuts

Until 28 December 2026 every pack was a Shortcut of its own: nine to add, about fifty taps. Now all commands are in **Shortwire Commands**, 689 actions. On an iPad it
takes about 2.5 s of each command to load and run it. It is not part of **Shortwire** itself, because a new version of that loses its setup line and arrives with the automation off, and commands are what changes.

## Safety is what the phone allows

Sending messages, calling, deleting and anything with money are **not in 0.1**. `setup --only` puts a list of commands in the setup line, and Shortwire refuses every other one. The list
is on the phone because the computer is where an agent could change it. Each command is marked `read` or `change` in `catalog.json`, and MCP tools carry the
matching annotations. A web page can tell an agent to do things: the README has a short, honest section about that.

## Parts

- `src/`: TypeScript, Node 20.3 or later, **no runtime dependencies**. `npx shortwire setup | run COMMAND name=value … | list | doctor | serve | mcp`.
  Settings in `~/.config/shortwire/config.json`, mode 0600. MCP over stdio, for clients before and after version 2026-07-28:
  `list_commands`, `read_phone`, `change_phone`. Reading and changing are two tools so that a client can allow the first and ask about the second.
- `packs/`: Python 3.9+, standard library only. Writes the Shortcuts from source and `catalog.json` (command, pack, arguments, read/change, needs iOS version, tested where).
- `dist-shortcuts/`: the signed files, built at release.
- `skills/shortwire/SKILL.md` for coding agents.

## Rules

- Nothing about any private system: no names, hosts, addresses, keys, app or device names of ours. Fresh history. MIT.
- A command is listed only when it has run successfully, and `catalog.json` says where: simulator or a real device, and which iOS.
- Failures say what to do next. No silent success: no answer within the time limit is an error that says so.
- Plain short English in everything a person reads. No emoji, no hype, no comparisons we have not measured.
