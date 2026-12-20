const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const { status } = require("minecraft-server-util");

const TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.DISCORD_CHANNEL_ID;
const HOST = process.env.MC_HOST || "andrewsmug.aternos.me";
const PORT = Number(process.env.MC_PORT || 23990);
const INTERVAL = Math.max(60, Number(process.env.POLL_SECONDS || 120));

if (!TOKEN || !CHANNEL_ID) {
  console.error("Missing DISCORD_TOKEN or DISCORD_CHANNEL_ID.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
let lastOnline = null;

function asText(value) {
  if (typeof value === "string") return value;
  if (value && typeof value.clean === "string") return value.clean;
  if (value && typeof value.raw === "string") return value.raw;
  return value == null ? "" : String(value);
}

function isAternosOffline(version, motd) {
  const text = `${version} ${motd}`.replace(/§[0-9a-fk-or]/gi, "").toLowerCase();
  return text.includes("this server is offline") || /(^|\\s)offline(\\s|$|[.!])/i.test(text);
}

async function checkServer() {
  try {
    const r = await status(HOST, PORT, { timeout: 8000 });
    const version = asText(r.version?.name) || "Unknown";
    const motd = asText(r.motd);

    // Aternos may answer a status ping while the actual game server is stopped.
    if (isAternosOffline(version, motd)) {
      return { online: false, reason: "Aternos status response says: server offline." };
    }
    return {
      online: true,
      players: r.players?.online ?? 0,
      maxPlayers: r.players?.max ?? "?",
      version,
      motd
    };
  } catch (e) {
    return { online: false, reason: e?.message || "Server did not respond." };
  }
}

function makeEmbed(info, title = "Minecraft server status") {
  const embed = new EmbedBuilder().setTitle(title).setTimestamp()
    .setFooter({ text: `${HOST}:${PORT}` });

  if (!info.online) {
    return embed.setColor(0xe74c3c).setDescription("🔴 **Offline**")
      .addFields({ name: "Details", value: String(info.reason || "Server did not respond.").slice(0, 900) });
  }

  embed.setColor(0x2ecc71).setDescription("🟢 **Online**")
    .addFields(
      { name: "Players", value: `${info.players}/${info.maxPlayers}`, inline: true },
      { name: "Version", value: String(info.version).slice(0, 100), inline: true }
    );
  if (info.motd) embed.addFields({ name: "MOTD", value: String(info.motd).slice(0, 900) });
  return embed;
}

async function announce(info, force = false) {
  const channel = await client.channels.fetch(CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    console.error("Cannot access the notification channel. Check its ID and bot permissions.");
    return;
  }
  if (force || lastOnline === null || info.online !== lastOnline) {
    await channel.send({ embeds: [makeEmbed(info, force ? "Current Minecraft server status" : "Minecraft server status changed")] });
  }
  lastOnline = info.online;
}

const command = new SlashCommandBuilder().setName("status").setDescription("Check the Minecraft server status.");

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  console.log(`Monitoring ${HOST}:${PORT} every ${INTERVAL} seconds.`);

  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: [command.toJSON()] });
    console.log("Registered /status command.");
  } catch (e) {
    console.error("Slash command registration failed:", e);
  }

  await announce(await checkServer(), true);
  setInterval(async () => announce(await checkServer()), INTERVAL * 1000);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "status") return;
  await interaction.deferReply();
  await interaction.editReply({ embeds: [makeEmbed(await checkServer())] });
});

client.login(TOKEN);
