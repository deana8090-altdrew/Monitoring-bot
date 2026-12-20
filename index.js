const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { status } = require("minecraft-server-util");

const TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.DISCORD_CHANNEL_ID;
const HOST = process.env.MC_HOST || "andrewsmug.aternos.me";
const PORT = Number(process.env.MC_PORT || 23990);
const INTERVAL = Math.max(60, Number(process.env.POLL_SECONDS || 120));
const PANEL_URL = process.env.ATERNOS_PANEL_URL || "https://aternos.org/server/";

if (!TOKEN || !CHANNEL_ID) {
  console.error("Missing DISCORD_TOKEN or DISCORD_CHANNEL_ID.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
let lastOnline = null;

function textOf(value) {
  if (typeof value === "string") return value;
  if (value && typeof value.clean === "string") return value.clean;
  if (value && typeof value.raw === "string") return value.raw;
  return value == null ? "" : String(value);
}

function aternosSaysOffline(version, motd) {
  const combined = `${version} ${motd}`.replace(/§[0-9a-fk-or]/gi, "").toLowerCase();
  return combined.includes("this server is offline") || /(^|\s)offline(\s|$|[.!])/i.test(combined);
}

async function checkServer() {
  try {
    const r = await status(HOST, PORT, { timeout: 8000 });
    const version = textOf(r.version?.name) || "Unknown";
    const motd = textOf(r.motd);
    if (aternosSaysOffline(version, motd)) {
      return { online: false, reason: "Aternos reports that the Minecraft server is offline." };
    }
    return {
      online: true, players: r.players?.online ?? 0, maxPlayers: r.players?.max ?? "?",
      version, motd
    };
  } catch (e) {
    return { online: false, reason: e?.message || "Server did not respond." };
  }
}

function makeStatusEmbed(info, title = "Minecraft server status") {
  const embed = new EmbedBuilder().setTitle(title).setTimestamp().setFooter({ text: `${HOST}:${PORT}` });
  if (!info.online) {
    return embed.setColor(0xe74c3c).setDescription("🔴 **Offline**")
      .addFields({ name: "Details", value: String(info.reason || "Server did not respond.").slice(0, 900) });
  }
  embed.setColor(0x2ecc71).setDescription("🟢 **Online**").addFields(
    { name: "Players", value: `${info.players}/${info.maxPlayers}`, inline: true },
    { name: "Version", value: String(info.version).slice(0, 100), inline: true }
  );
  if (info.motd) embed.addFields({ name: "MOTD", value: String(info.motd).slice(0, 900) });
  return embed;
}

async function notify(info, force = false) {
  const channel = await client.channels.fetch(CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    console.error("Cannot access notification channel. Check channel ID and bot permissions.");
    return;
  }
  if (force || lastOnline === null || info.online !== lastOnline) {
    await channel.send({ embeds: [makeStatusEmbed(info, force ? "Current Minecraft server status" : "Minecraft server status changed")] });
  }
  lastOnline = info.online;
}

const commands = [
  new SlashCommandBuilder().setName("status").setDescription("Check whether the Minecraft server is online."),
  new SlashCommandBuilder().setName("start").setDescription("Get the Aternos panel link to start the server manually."),
  new SlashCommandBuilder().setName("ip").setDescription("Show the Minecraft server address and port."),
  new SlashCommandBuilder().setName("players").setDescription("Show the current online player count."),
  new SlashCommandBuilder().setName("help").setDescription("Show the monitor bot commands.")
];

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  console.log(`Monitoring ${HOST}:${PORT} every ${INTERVAL} seconds.`);
  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands.map(c => c.toJSON()) });
    console.log("Registered /status, /start, /ip, /players, and /help.");
  } catch (e) {
    console.error("Slash command registration failed:", e);
  }
  await notify(await checkServer(), true);
  setInterval(async () => notify(await checkServer()), INTERVAL * 1000);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "status") {
    await interaction.deferReply();
    return interaction.editReply({ embeds: [makeStatusEmbed(await checkServer())] });
  }

  if (interaction.commandName === "start") {
    const current = await checkServer();
    if (current.online) {
      return interaction.reply({ content: "🟢 Your Minecraft server already appears to be online.", ephemeral: true });
    }
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel("Open Aternos panel").setStyle(ButtonStyle.Link).setURL(PANEL_URL)
    );
    return interaction.reply({
      content: "🔴 Your server appears offline. Open Aternos and start it manually. This bot cannot start Aternos servers automatically.",
      components: [row], ephemeral: true
    });
  }

  if (interaction.commandName === "ip") {
    const embed = new EmbedBuilder().setTitle("Minecraft server address").setColor(0x3498db)
      .addFields(
        { name: "Address", value: `\`${HOST}\``, inline: true },
        { name: "Port", value: `\`${PORT}\``, inline: true },
        { name: "Edition", value: "Java Edition" }
      );
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (interaction.commandName === "players") {
    await interaction.deferReply();
    const current = await checkServer();
    if (!current.online) return interaction.editReply("🔴 The server is offline, so no player count is available.");
    return interaction.editReply(`🟢 **${current.players}/${current.maxPlayers}** players online.`);
  }

  if (interaction.commandName === "help") {
    const embed = new EmbedBuilder().setTitle("Minecraft Monitor Commands").setColor(0x5865f2)
      .setDescription([
        "`/status` — Check server status and version.",
        "`/start` — Get the Aternos panel link if offline.",
        "`/ip` — Show server address and port.",
        "`/players` — Check current player count.",
        "`/help` — Show this command list."
      ].join("\n"))
      .setFooter({ text: "Monitoring only. Start the server manually through Aternos." });
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }
});

client.login(TOKEN);
