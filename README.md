# Aternos Discord Monitor v2.6.1

## Commands
`/status`, `/start`, `/ip`, `/players`, `/uptime`, `/version`, `/playerinfo`, `/ping`, `/motd`, `/serverinfo`, `/history`, `/help`.

## v2.6.0 features (retained in v2.6.1)

- `/ping`: Discord WebSocket latency.
- `/motd`: server message of the day.
- `/serverinfo`: full server information embed.
- `/history`: recent status and player-count changes since the bot started.
- Auto-updating dashboard message with status, players, version, uptime, IP, and last check.
- Dashboard edits one existing bot message rather than posting a new one each poll.

## Railway deployment
1. Download and extract this ZIP.
2. Replace the project files in your GitHub repository with these files.
3. Commit the changes and wait for Railway to redeploy.
4. Keep existing variables: `DISCORD_TOKEN`, `DISCORD_CHANNEL_ID`, `MC_HOST`, `MC_PORT`, and `POLL_SECONDS`.
5. Optional: set `DASHBOARD_CHANNEL_ID` to a separate text channel for the dashboard.
6. Optional: set `DISCORD_GUILD_ID` to your Discord server ID for faster slash-command updates. Without it, global command registration can take time.

## Limitations
- Dashboard and history reflect the bot's periodic checks.
- Uptime and history reset when the bot restarts.
- Player names and `/playerinfo` depend on the server exposing its player sample.
- Players who join and leave between polls may be missed.
- `/start` only links to Aternos for manual startup; it does not start the server automatically.

## v2.6.1 hotfix
- Updated the default Minecraft server address to `HoRiZoNSMP12.aternos.me`.
- No command, dashboard, or notification behavior changes.
