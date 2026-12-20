# Aternos Discord Monitor v2.0

Commands:
- `/status` — status, player count, version and MOTD.
- `/start` — if offline, gives a button to open Aternos and start manually.
- `/ip` — shows address and port.
- `/players` — shows current player count.
- `/help` — lists commands.

This bot monitors only. It does not automate Aternos startup or bypass inactivity rules. Dawn Launcher can be configured separately through Aternos' supported setup.

Railway variables: `DISCORD_TOKEN`, `DISCORD_CHANNEL_ID`, `MC_HOST=andrewsmug.aternos.me`, `MC_PORT=23990`, `POLL_SECONDS=120`, and optional `ATERNOS_PANEL_URL=https://aternos.org/server/`.
Deploy as a Railway service/worker from GitHub. Never commit your bot token.
