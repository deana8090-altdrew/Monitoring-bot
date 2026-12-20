const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");
const { status } = require("minecraft-server-util");

const TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.DISCORD_CHANNEL_ID;
const SERVER_HOST = process.env.MC_HOST || "andrewsmug.aternos.me";
const SERVER_PORT = Number(process.env.MC_PORT || 23990);
const POLL_SECONDS = Math.max(60, Number(process.env.POLL_SECONDS || 120));

if (!TOKEN || !CHANNEL_ID) {
  console.error("Missing DISCORD_TOKEN or DISCORD_CHANNEL_ID environment variable.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
let lastOnline = null;
let lastStatus = null;

const statusCommand = new SlashCommandBuilder()
  .setName("status")
  .setDescription("Check the current Minecraft server status.");

async function checkServer() {
  try {
    const result = await status(SERVER_HOST, SERVER_PORT, { timeout: 8000 });
    return {
      online: true,
      players: result.players?.online ?? 0,
      maxPlayers: result.players?.max ?? "?",
      version: result.version?.name ?? "Unknown",
      motd: result.motd?.clean ?? ""
    };
  } catch (error) {
    return {
      online: false,
      error: error?.message || "Server did not respond"
    };
  }
}

function makeEmbed(info, title = "Minecraft server status") {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setTimestamp()
    .setFooter({ text: `${SERVER_HOST}:${SERVER_PORT}` });

  if (info.online) {
    embed
      .setColor(0x2ecc71)
      .setDescription("🟢 **Online**")
      .addFields(
        { name: "Players", value: `${info.players}/${info.maxPlayers}`, inline: true },
        { name: "Version", value: String(info.version).slice(0, 100), inline: true }
      );
    if (info.motd) {
      embed.addFields({ name: "MOTD", value: String(info.motd).slice(0, 900) });
    }
  } else {
    embed
      .setColor(0xe74c3c)
      .setDescription("🔴 **Offline or not responding**")
      .addFields({ name: "Address", value: `${SERVER_HOST}:${SERVER_PORT}` });
  }
  return embed;
}

async function announceStatus(info, force = false) {
  const channel = await client.channels.fetch(CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    console.error("Could not access the configured Discord text channel. Check the channel ID and bot permissions.");
    return;
  }

  if (force || lastOnline === null || info.online !== lastOnline) {
    await channel.send({ embeds: [makeEmbed(info, force ? "Current Minecraft server status" : "Minecraft server status changed")] });
  }
  lastOnline = info.online;
  lastStatus = info;
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  console.log(`Monitoring ${SERVER_HOST}:${SERVER_PORT} every ${POLL_SECONDS} seconds.`);

  const rest = new REST({ version: "10" }).setToken(TOKEN);
  try {
    await rest.put(Routes.applicationCommands(client.user.id), {
      body: [statusCommand.toJSON()]
    });
    console.log("Registered /status command.");
  } catch (error) {
    console.error("Could not register /status command:", error);
  }

  const first = await checkServer();
  await announceStatus(first, true);

  setInterval(async () => {
    const current = await checkServer();
    await announceStatus(current);
  }, POLL_SECONDS * 1000);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "status") return;
  await interaction.deferReply();
  const info = await checkServer();
  await interaction.editReply({ embeds: [makeEmbed(info)] });
});

client.login(TOKEN);
