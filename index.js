const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits
} = require("discord.js");
const { status } = require("minecraft-server-util");

const TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.DISCORD_CHANNEL_ID;
const GUILD_ID = process.env.DISCORD_GUILD_ID || "";
const MC_HOST = process.env.MC_HOST || "andrewsmug.aternos.me";
const MC_PORT = Number(process.env.MC_PORT || 23990);
const POLL_SECONDS = Math.max(30, Number(process.env.POLL_SECONDS || 120));
const ATERNOS_PANEL_URL = process.env.ATERNOS_PANEL_URL || "https://aternos.org/server/";

if (!TOKEN) {
  console.error("Missing DISCORD_TOKEN environment variable.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

let previousOnline = null;
let previousPlayerCount = null;
let previousPlayerNames = null;
let onlineSince = null;
let lastStatus = null;
let checking = false;

const commands = [
  new SlashCommandBuilder().setName("status").setDescription("Check the Minecraft server status"),
  new SlashCommandBuilder().setName("start").setDescription("Get the Aternos panel link to start the server"),
  new SlashCommandBuilder().setName("ip").setDescription("Show the Minecraft server address"),
  new SlashCommandBuilder().setName("players").setDescription("Show the current online player count"),
  new SlashCommandBuilder().setName("uptime").setDescription("Show how long the server has been online"),
  new SlashCommandBuilder().setName("version").setDescription("Show the Minecraft server version"),
  new SlashCommandBuilder()
    .setName("playerinfo")
    .setDescription("Check whether a player appears in the server's online player list")
    .addStringOption(option =>
      option.setName("username").setDescription("Minecraft username").setRequired(true)
    ),
  new SlashCommandBuilder().setName("help").setDescription("List available bot commands")
].map(command => command.toJSON());

function cleanText(value) {
  if (value == null) return "Unknown";
  if (typeof value === "string") return value.replace(/§[0-9A-FK-OR]/gi, "").trim() || "Unknown";
  if (typeof value === "object") {
    if (typeof value.clean === "string") return cleanText(value.clean);
    if (typeof value.text === "string") return cleanText(value.text);
    if (Array.isArray(value.extra)) return value.extra.map(cleanText).join("");
    return JSON.stringify(value);
  }
  return String(value);
}

function getMotd(data) {
  return cleanText(data?.motd?.clean ?? data?.motd?.raw ?? data?.motd);
}

function getPlayers(data) {
  return Array.isArray(data?.players?.sample) ? data.players.sample : [];
}

function getPlayerNames(data) {
  return getPlayers(data)
    .map(player => player?.name)
    .filter(Boolean);
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours || days) parts.push(`${hours}h`);
  if (minutes || hours || days) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(" ");
}

function isAternosOffline(data) {
  const version = cleanText(data?.version?.name);
  const motd = getMotd(data);
  return /offline/i.test(version) || /this server is offline/i.test(motd);
}

async function getServerStatus() {
  const data = await status(MC_HOST, MC_PORT, { timeout: 7000 });
  if (isAternosOffline(data)) throw new Error("Aternos reports that the server is offline.");
  return data;
}

async function sendStatusNotification(message) {
  if (!CHANNEL_ID) return;
  const channel = await client.channels.fetch(CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  await channel.send(message).catch(error => console.error("Notification failed:", error.message));
}

async function pollServer() {
  if (checking) return;
  checking = true;
  try {
    const data = await getServerStatus();
    const online = true;
    const count = Number(data.players?.online || 0);
    const max = Number(data.players?.max || 0);
    const names = getPlayerNames(data);
    const now = Date.now();

    if (!onlineSince) onlineSince = now;

    if (previousOnline === false) {
      await sendStatusNotification("🟢 **Minecraft server is now ONLINE!**");
    }

    if (previousPlayerCount !== null && count !== previousPlayerCount) {
      const direction = count > previousPlayerCount ? "📥" : "📤";
      let details = "";
      if (previousPlayerNames && names.length) {
        const oldSet = new Set(previousPlayerNames.map(n => n.toLowerCase()));
        const newSet = new Set(names.map(n => n.toLowerCase()));
        const joined = names.filter(n => !oldSet.has(n.toLowerCase()));
        const left = previousPlayerNames.filter(n => !newSet.has(n.toLowerCase()));
        const changes = [];
        if (joined.length) changes.push(`Joined: **${joined.join(", ")}**`);
        if (left.length) changes.push(`Left: **${left.join(", ")}**`);
        if (changes.length) details = `\n${changes.join(" · ")}`;
      }
      await sendStatusNotification(
        `${direction} **Player count changed:** ${previousPlayerCount}/${max || "?"} → ${count}/${max || "?"}${details}`
      );
    }

    previousOnline = true;
    previousPlayerCount = count;
    previousPlayerNames = names.length ? names : null;
    lastStatus = data;
  } catch (error) {
    if (previousOnline !== false) {
      await sendStatusNotification("🔴 **Minecraft server is now OFFLINE or unreachable.**");
    }
    previousOnline = false;
    previousPlayerCount = null;
    previousPlayerNames = null;
    onlineSince = null;
    lastStatus = null;
  } finally {
    checking = false;
  }
}

function makeStatusEmbed(data) {
  const count = Number(data.players?.online || 0);
  const max = Number(data.players?.max || 0);
  return new EmbedBuilder()
    .setColor(0x2ecc71)
    .setTitle("🟢 Minecraft Server Online")
    .addFields(
      { name: "Players", value: `${count}/${max || "?"}`, inline: true },
      { name: "Version", value: cleanText(data.version?.name), inline: true },
      { name: "Address", value: `${MC_HOST}:${MC_PORT}`, inline: false },
      { name: "MOTD", value: getMotd(data).slice(0, 1000), inline: false }
    )
    .setTimestamp();
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);
    if (GUILD_ID) {
      await rest.put(Routes.applicationGuildCommands(client.user.id, GUILD_ID), { body: commands });
      console.log(`Registered commands to guild ${GUILD_ID}`);
    } else {
      await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
      console.log("Registered global slash commands (may take a little while to appear).");
    }
  } catch (error) {
    console.error("Command registration failed:", error);
  }

  await pollServer();
  setInterval(pollServer, POLL_SECONDS * 1000);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const command = interaction.commandName;
  await interaction.deferReply({ ephemeral: command === "start" });

  if (command === "start") {
    try {
      const data = await getServerStatus();
      return interaction.editReply(`🟢 The server is already online! **${data.players.online}/${data.players.max}** players.`);
    } catch {
      return interaction.editReply({
        content: "🔴 The server appears to be offline. Open Aternos and start it manually:",
        components: [{
          type: 1,
          components: [{
            type: 2,
            style: 5,
            label: "Open Aternos Panel",
            url: ATERNOS_PANEL_URL
          }]
        }]
      });
    }
  }

  if (command === "ip") {
    return interaction.editReply(`🎮 **Java Edition Server**\nAddress: \`${MC_HOST}\`\nPort: \`${MC_PORT}\``);
  }

  if (command === "help") {
    return interaction.editReply(
      "**Available commands**\n" +
      "`/status` - Check server status\n" +
      "`/start` - Get the Aternos startup link\n" +
      "`/ip` - Show server address\n" +
      "`/players` - Show online player count\n" +
      "`/uptime` - Show current observed uptime\n" +
      "`/version` - Show Minecraft version\n" +
      "`/playerinfo` - Check a player's online status\n" +
      "`/help` - Show this command list"
    );
  }

  if (command === "uptime") {
    try {
      const data = await getServerStatus();
      if (!onlineSince) onlineSince = Date.now();
      return interaction.editReply(`🟢 Server is online.\n**Observed uptime:** ${formatDuration(Date.now() - onlineSince)}\n*Uptime tracking resets if the bot restarts or loses its server connection.*`);
    } catch {
      onlineSince = null;
      return interaction.editReply("🔴 The server is offline or unreachable.");
    }
  }

  if (command === "status" || command === "players" || command === "version") {
    try {
      const data = await getServerStatus();
      lastStatus = data;
      if (command === "status") return interaction.editReply({ embeds: [makeStatusEmbed(data)] });
      if (command === "players") {
        return interaction.editReply(`👥 **Players online:** ${data.players.online}/${data.players.max}`);
      }
      return interaction.editReply(`🧩 **Minecraft version:** ${cleanText(data.version?.name)}`);
    } catch {
      return interaction.editReply("🔴 The server is offline or unreachable.");
    }
  }

  if (command === "playerinfo") {
    const username = interaction.options.getString("username", true).trim();
    try {
      const data = await getServerStatus();
      const names = getPlayerNames(data);
      const found = names.find(name => name.toLowerCase() === username.toLowerCase());
      if (found) {
        return interaction.editReply(`🟢 **${found}** appears in the online player list.`);
      }
      if (names.length === 0) {
        return interaction.editReply("⚠️ The server is online, but its status response doesn't expose the player list. I can't verify individual players right now.");
      }
      return interaction.editReply(`⚪ **${username}** was not found in the player list currently exposed by the server.`);
    } catch {
      return interaction.editReply("🔴 The server is offline or unreachable, so player status can't be checked.");
    }
  }
});

client.login(TOKEN);
