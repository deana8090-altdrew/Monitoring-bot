const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle
} = require("discord.js");
const { status } = require("minecraft-server-util");

const TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.DISCORD_CHANNEL_ID;
const DASHBOARD_CHANNEL_ID = process.env.DASHBOARD_CHANNEL_ID || CHANNEL_ID;
const GUILD_ID = process.env.DISCORD_GUILD_ID || "";
const MC_HOST = process.env.MC_HOST || "HoRiZoNSMP12.aternos.me";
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
let lastSuccessfulCheck = null;
let dashboardMessage = null;
let checking = false;
const history = [];
const HISTORY_LIMIT = 10;

const commands = [
  new SlashCommandBuilder().setName("status").setDescription("Check the Minecraft server status"),
  new SlashCommandBuilder().setName("start").setDescription("Get the Aternos panel link to start the server"),
  new SlashCommandBuilder().setName("ip").setDescription("Show the Minecraft server address"),
  new SlashCommandBuilder().setName("players").setDescription("Show the current online player count"),
  new SlashCommandBuilder().setName("uptime").setDescription("Show observed server uptime"),
  new SlashCommandBuilder().setName("version").setDescription("Show the Minecraft server version"),
  new SlashCommandBuilder().setName("playerinfo").setDescription("Check whether a player appears online")
    .addStringOption(o => o.setName("username").setDescription("Minecraft username").setRequired(true)),
  new SlashCommandBuilder().setName("ping").setDescription("Check Discord bot latency"),
  new SlashCommandBuilder().setName("motd").setDescription("Display the server MOTD"),
  new SlashCommandBuilder().setName("serverinfo").setDescription("Show full server information"),
  new SlashCommandBuilder().setName("history").setDescription("Show recent server status changes"),
  new SlashCommandBuilder().setName("help").setDescription("List available bot commands")
].map(c => c.toJSON());

function clean(value) {
  if (value == null) return "Unknown";
  if (typeof value === "string") return value.replace(/§[0-9A-FK-OR]/gi, "").trim() || "Unknown";
  if (typeof value === "object") {
    if (typeof value.clean === "string") return clean(value.clean);
    if (typeof value.text === "string") return clean(value.text);
    if (Array.isArray(value.extra)) return value.extra.map(clean).join("");
    return JSON.stringify(value);
  }
  return String(value);
}
function motd(data) { return clean(data?.motd?.clean ?? data?.motd?.raw ?? data?.motd); }
function names(data) {
  return Array.isArray(data?.players?.sample) ? data.players.sample.map(p => p?.name).filter(Boolean) : [];
}
function duration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60), sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h || d) parts.push(`${h}h`);
  if (m || h || d) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(" ");
}
function addHistory(label) {
  history.unshift({ label, at: new Date() });
  if (history.length > HISTORY_LIMIT) history.pop();
}
function isOffline(data) {
  return /offline/i.test(clean(data?.version?.name)) || /this server is offline/i.test(motd(data));
}
async function getStatus() {
  const data = await status(MC_HOST, MC_PORT, { timeout: 7000 });
  if (isOffline(data)) throw new Error("Aternos reports offline");
  return data;
}
async function textChannel(id) {
  if (!id) return null;
  const ch = await client.channels.fetch(id).catch(() => null);
  return ch?.isTextBased() ? ch : null;
}
async function notify(message) {
  const ch = await textChannel(CHANNEL_ID);
  if (ch) await ch.send(message).catch(e => console.error("Notification failed:", e.message));
}
function serverEmbed(data) {
  return new EmbedBuilder().setColor(0x2ecc71).setTitle("🟢 Minecraft Server Online")
    .addFields(
      { name: "Players", value: `${data.players?.online ?? 0}/${data.players?.max ?? "?"}`, inline: true },
      { name: "Version", value: clean(data.version?.name), inline: true },
      { name: "Address", value: `${MC_HOST}:${MC_PORT}` },
      { name: "MOTD", value: motd(data).slice(0, 1000) }
    ).setTimestamp();
}
function dashboardEmbed() {
  if (!lastStatus) {
    return new EmbedBuilder().setColor(0xe74c3c).setTitle("🔴 Minecraft Server Dashboard")
      .setDescription("The server is offline or currently unreachable.")
      .addFields({ name: "Address", value: `${MC_HOST}:${MC_PORT}`, inline: true },
        { name: "Last successful check", value: lastSuccessfulCheck ? `<t:${Math.floor(lastSuccessfulCheck.getTime()/1000)}:R>` : "None", inline: true })
      .setFooter({ text: "Aternos Monitor v2.6.1" }).setTimestamp();
  }
  return new EmbedBuilder().setColor(0x2ecc71).setTitle("🟢 Minecraft Server Dashboard")
    .setDescription(motd(lastStatus).slice(0, 1000))
    .addFields(
      { name: "Status", value: "Online", inline: true },
      { name: "Players", value: `${lastStatus.players?.online ?? 0}/${lastStatus.players?.max ?? "?"}`, inline: true },
      { name: "Version", value: clean(lastStatus.version?.name), inline: true },
      { name: "Uptime", value: onlineSince ? duration(Date.now() - onlineSince) : "Collecting...", inline: true },
      { name: "Server IP", value: `\`${MC_HOST}:${MC_PORT}\``, inline: true },
      { name: "Last checked", value: lastSuccessfulCheck ? `<t:${Math.floor(lastSuccessfulCheck.getTime()/1000)}:R>` : "Unknown", inline: true }
    ).setFooter({ text: "Aternos Monitor v2.6.1 • Auto-updating dashboard" }).setTimestamp();
}
async function updateDashboard() {
  const ch = await textChannel(DASHBOARD_CHANNEL_ID);
  if (!ch) return;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel("Aternos Panel").setStyle(ButtonStyle.Link).setURL(ATERNOS_PANEL_URL)
  );
  const payload = { embeds: [dashboardEmbed()], components: [row] };
  try {
    if (dashboardMessage) return await dashboardMessage.edit(payload);
    const recent = await ch.messages.fetch({ limit: 30 }).catch(() => null);
    if (recent) dashboardMessage = recent.find(m =>
      m.author.id === client.user.id && m.embeds[0]?.footer?.text?.includes("Aternos Monitor v2.6.1")
    ) || null;
    if (dashboardMessage) await dashboardMessage.edit(payload);
    else dashboardMessage = await ch.send(payload);
  } catch (e) {
    console.error("Dashboard update failed:", e.message);
    dashboardMessage = null;
  }
}
async function pollServer() {
  if (checking) return;
  checking = true;
  try {
    const data = await getStatus();
    const count = Number(data.players?.online || 0);
    const max = Number(data.players?.max || 0);
    const currentNames = names(data);
    const now = Date.now();

    if (!onlineSince) {
      onlineSince = now;
      if (previousOnline === false) {
        addHistory("Server came online");
        await notify("🟢 **Minecraft server is now ONLINE!**");
      } else addHistory("Monitoring started while server was online");
    }

    if (previousPlayerCount !== null && count !== previousPlayerCount) {
      let detail = "";
      if (previousPlayerNames && currentNames.length) {
        const oldSet = new Set(previousPlayerNames.map(n => n.toLowerCase()));
        const newSet = new Set(currentNames.map(n => n.toLowerCase()));
        const joined = currentNames.filter(n => !oldSet.has(n.toLowerCase()));
        const left = previousPlayerNames.filter(n => !newSet.has(n.toLowerCase()));
        const parts = [];
        if (joined.length) parts.push(`Joined: **${joined.join(", ")}**`);
        if (left.length) parts.push(`Left: **${left.join(", ")}**`);
        if (parts.length) detail = `\n${parts.join(" · ")}`;
      }
      addHistory(`Player count changed: ${previousPlayerCount} → ${count}`);
      await notify(`${count > previousPlayerCount ? "📥" : "📤"} **Player count changed:** ${previousPlayerCount}/${max || "?"} → ${count}/${max || "?"}${detail}`);
    }

    previousOnline = true;
    previousPlayerCount = count;
    previousPlayerNames = currentNames.length ? currentNames : null;
    lastStatus = data;
    lastSuccessfulCheck = new Date(now);
  } catch (e) {
    if (previousOnline !== false) {
      addHistory("Server went offline or became unreachable");
      await notify("🔴 **Minecraft server is now OFFLINE or unreachable.**");
    }
    previousOnline = false;
    previousPlayerCount = null;
    previousPlayerNames = null;
    onlineSince = null;
    lastStatus = null;
  } finally {
    checking = false;
    await updateDashboard();
  }
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);
    const route = GUILD_ID ? Routes.applicationGuildCommands(client.user.id, GUILD_ID) : Routes.applicationCommands(client.user.id);
    await rest.put(route, { body: commands });
    console.log(GUILD_ID ? "Guild slash commands registered." : "Global slash commands registered.");
  } catch (e) { console.error("Command registration failed:", e); }
  await pollServer();
  setInterval(pollServer, POLL_SECONDS * 1000);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;
  const cmd = interaction.commandName;
  await interaction.deferReply({ ephemeral: cmd === "start" });

  if (cmd === "ping") return interaction.editReply(`🏓 Pong! Discord WebSocket latency: **${client.ws.ping}ms**.`);
  if (cmd === "ip") return interaction.editReply(`🎮 **Java Edition Server**\nAddress: \`${MC_HOST}\`\nPort: \`${MC_PORT}\``);
  if (cmd === "help") return interaction.editReply(
    "**Available commands**\n`/status` `/start` `/ip` `/players` `/uptime` `/version` `/playerinfo` `/ping` `/motd` `/serverinfo` `/history` `/help`"
  );
  if (cmd === "start") {
    try {
      const data = await getStatus();
      return interaction.editReply(`🟢 Server is already online! **${data.players?.online ?? 0}/${data.players?.max ?? "?"}** players.`);
    } catch {
      const row = new ActionRowBuilder().addComponents(new ButtonBuilder()
        .setLabel("Open Aternos Panel").setStyle(ButtonStyle.Link).setURL(ATERNOS_PANEL_URL));
      return interaction.editReply({ content: "🔴 Server appears offline. Start it manually from Aternos:", components: [row] });
    }
  }

  if (["status", "players", "uptime", "version", "playerinfo", "motd", "serverinfo"].includes(cmd) && !lastStatus) {
    try {
      lastStatus = await getStatus();
      if (!onlineSince) onlineSince = Date.now();
      lastSuccessfulCheck = new Date();
    } catch { return interaction.editReply("🔴 The server is offline or unreachable."); }
  }

  if (cmd === "status") return interaction.editReply({ embeds: [serverEmbed(lastStatus)] });
  if (cmd === "players") return interaction.editReply(`👥 **Players online:** ${lastStatus.players?.online ?? 0}/${lastStatus.players?.max ?? "?"}`);
  if (cmd === "uptime") return interaction.editReply(`🟢 **Observed uptime:** ${onlineSince ? duration(Date.now() - onlineSince) : "Collecting..."}\n*Resets if the bot restarts or loses its server connection.*`);
  if (cmd === "version") return interaction.editReply(`🧩 **Minecraft version:** ${clean(lastStatus.version?.name)}`);
  if (cmd === "motd") return interaction.editReply(`📜 **Server MOTD**\n${motd(lastStatus)}`);
  if (cmd === "serverinfo") return interaction.editReply({ embeds: [dashboardEmbed()] });
  if (cmd === "playerinfo") {
    const username = interaction.options.getString("username", true).trim();
    const list = names(lastStatus);
    const found = list.find(n => n.toLowerCase() === username.toLowerCase());
    if (found) return interaction.editReply(`🟢 **${found}** appears in the online player list.`);
    if (!list.length) return interaction.editReply("⚠️ Server is online, but its status response does not expose player names. I can't verify individual players right now.");
    return interaction.editReply(`⚪ **${username}** was not found in the exposed online player list.`);
  }
  if (cmd === "history") {
    if (!history.length) return interaction.editReply("No status history recorded since the bot started.");
    return interaction.editReply(`📜 **Recent server history**\n${history.map(x => `• <t:${Math.floor(x.at.getTime()/1000)}:t> — ${x.label}`).join("\n")}`);
  }
});

client.login(TOKEN);
