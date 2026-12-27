# shortwire

Use `shortwire list` to see commands installed on the phone. Run a command with
`shortwire run NAME key=value`; add `--json` for machine-readable output and
`--timeout SECONDS` when a command needs more time. `shortwire doctor` checks
that the phone can answer. A command only exists when its signed Shortcut pack
is installed on the phone.

Treat `kind: change` commands as actions that need confirmation. Do not copy
keys into chat or logs. `shortwire setup` prints the key once. The default ntfy
relay can be read by its server owner, so use `--relay` and a private HTTPS or
Tailscale address when job contents must stay private.
