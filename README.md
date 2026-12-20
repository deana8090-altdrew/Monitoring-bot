# Aternos Discord Server Monitor

This is a lightweight Discord bot that checks your Aternos **Java Edition** server and posts when its status changes. It also provides the `/status` slash command.

## Important Aternos note

This bot only monitors the server. It does **not** start the Aternos server, keep it awake, or bypass Aternos' queue/idle rules. Aternos may appear offline when the server has stopped.

## Railway deployment

1. Create a Discord application and bot in the Discord Developer Portal.
2. Copy the bot token. Keep it private; never post it in chat or commit it to Git.
3. Invite the bot to your Discord server with the `bot` and `applications.commands` scopes. Give it permission to view the chosen channel, send messages, and embed links.
4. Enable Developer Mode in Discord, then copy the ID of the text channel where status updates should appear.
5. Upload this project to a GitHub repository, or use Railway's supported project upload/deploy flow.
6. Deploy it as a **worker/service**, not a static website.
7. In Railway, open the service's Variables tab and add the values from `.env.example`.
8. Deploy. Check the Railway logs for `Logged in as...` and `Registered /status command.`

## Variables

- `DISCORD_TOKEN`: your Discord bot token
- `DISCORD_CHANNEL_ID`: channel ID for status notifications
- `MC_HOST`: `andrewsmug.aternos.me`
- `MC_PORT`: `23990`
- `POLL_SECONDS`: check interval; minimum is 60 seconds

## Commands

- `/status` — checks the server immediately and replies in Discord.

The bot posts once when it starts and again when the server changes between online and offline. It does not post every polling cycle.
