# shortwire: design

**Let your agent use your iPhone, without looking at the screen.** Claude Code, Codex or any MCP client runs commands on a real
iPhone or iPad through Apple's own Shortcuts: set an alarm, switch AirPods to transparency, read the battery, find a reminder, turn on a Focus.
The phone can be locked in a pocket. No jailbreak, no Mac, no cable, no developer account.

Screen-driving tools (phonedriver, agent-iphone) tap what a person would tap. They can do things shortwire cannot. We say so.

## How a command travels

1. The computer writes a job to the relay and publishes a wake-up with ntfy (https://ntfy.sh, open source, free iPhone app).
2. The ntfy notification starts the Shortcut **Shortwire** (iOS 27 automation "when I get a notification", app ntfy, title "shortwire").
3. Shortwire fetches the job, checks its signature, runs the pack's Shortcut **by name** with the arguments, and posts the answer.
4. It looks for a follow-up for about 12 s, so several commands need one wake-up.

## Relay: two ways, same messages

- **ntfy** (default, nothing to run): jobs in topic `<base>-jobs`, answers in `<base>-answers`, wake-ups in `<base>`. `<base>` is `sw-` and 32 random hex
  characters. The notification itself never contains the job. The server's owner can read jobs and answers: say this plainly, at setup and in the README.
- **own relay**: `shortwire serve` keeps jobs and answers on the user's own computer (Tailscale or an HTTPS address); only the wake-up goes through ntfy. Same JSON.
  Every request to it needs the header `X-Shortwire-Key`.

## Messages (JSON)

Job: `{"v":1,"id":"<uuid>","t":<unix seconds>,"run":"Shortwire Audio","args":"<JSON text, always with \"command\">","sig":"<hex>"}`
`sig` = SHA-256 hex of the UTF-8 text `key + "\n" + id + "\n" + t + "\n" + run + "\n" + args + "\n" + key`. (Shortcuts has a SHA-256 action and no HMAC; the key on both
sides avoids length extension.) `args` is signed as the exact text. The phone refuses a wrong `sig`, a `t` more than 120 s away, and an `id` it has just run.
Answer: `{"v":1,"id":"<same>","ok":true,"answer":<any JSON or text>}` or `{"ok":false,"error":"…"}`. The computer accepts an answer only for an id it is waiting for.

## Safety is what is installed on the phone

Commands come in **packs**, one signed `.shortcut` file each. What is not installed cannot be run, whatever an agent is told. Reading and small, reversible things are in the
basic packs. Sending messages, calling, deleting and anything with money are **not in 0.1**. Each command is marked `read` or `change` in `catalog.json`, and MCP tools carry the
matching annotations. A web page can tell an agent to do things: the README has a short, honest section about that.

## Parts

- `src/`: TypeScript, Node 20 or later, **no runtime dependencies**. `npx shortwire setup | run COMMAND k=v … | list | doctor | serve | mcp`.
  Settings in `~/.config/shortwire/config.json`, mode 0600. MCP over stdio: `list_commands`, `run_command`, plus `phone_state`. Few tools, small schemas.
- `packs/`: Python 3.9+, standard library only. Writes the Shortcuts from source and `catalog.json` (command, pack, arguments, read/change, needs iOS version, tested where).
- `dist-shortcuts/`: the signed files, built at release.
- `skills/shortwire/SKILL.md` for coding agents.

## Rules

- Nothing about any private system: no names, hosts, addresses, keys, app or device names of ours. Fresh history. MIT.
- A command is listed only when it has run successfully, and `catalog.json` says where: simulator or a real device, and which iOS.
- Failures say what to do next. No silent success: no answer within the time limit is an error that says so.
- Plain short English in everything a person reads. No emoji, no hype, no comparisons we have not measured.
