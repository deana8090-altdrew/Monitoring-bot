# Aternos Discord Monitor v2.5.0

A Discord bot that monitors an Aternos Minecraft Java server.

## Commands
- `/status` - Server status, player count, version, and MOTD.
- `/start` - If offline, provides a link to the Aternos panel for manual startup. It does not start Aternos automatically.
- `/ip` - Server address and port.
- `/players` - Current player count.
- `/uptime` - Time the bot has observed the server online. Tracking resets if the bot restarts or loses connection.
- `/version` - Minecraft server version.
- `/playerinfo username:<name>` - Checks the server's exposed online-player sample.
- `/help` - Command list.

## Automatic notifications
- Server online/offline state changes.
- Player-count changes, with join/leave names when the server exposes a player sample.

## Railway setup
1. Upload/replace `index.js`, `package.json`, `.gitignore`, and `README.md` in your GitHub repository.
2. Commit the changes. Railway should redeploy automatically.
3. Keep your existing Railway variables:
   - `DISCORD_TOKEN`
   - `DISCORD_CHANNEL_ID`
   - `MC_HOST`
   - `MC_PORT`
   - `POLL_SECONDS`
4. Optional: set `DISCORD_GUILD_ID` to your Discord server ID for faster slash-command registration. If omitted, commands register globally and can take time to appear.
5. Optional: set `ATERNOS_PANEL_URL` if you use a different Aternos panel link.

## Notes and limitations
- Player-count notifications are based on the polling interval, so a player who joins and leaves between checks may not be detected.
- `/playerinfo` and join/leave names depend on the server exposing its player sample. Some servers do not expose this list, even when the player count is available.
- Uptime is measured by this bot's observation, not by Aternos' internal server start time.
- The bot cannot start an Aternos server automatically. `/start` only links to the Aternos panel.
