# Aternos Discord Monitor v1.1

Monitors an Aternos Java server, posts status changes, and supports `/status`.
It does not start the server or bypass Aternos inactivity rules.

Deploy as a Railway worker/service and set:
- `DISCORD_TOKEN`
- `DISCORD_CHANNEL_ID`
- `MC_HOST=andrewsmug.aternos.me`
- `MC_PORT=23990`
- `POLL_SECONDS=120`

Aternos can answer a status ping while the actual game server is stopped. This version checks the returned version and MOTD for Aternos' offline text before reporting Online.
