const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  SlashCommandBuilder,
  REST,
  Routes,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require('discord.js');

const TOKEN = process.env.TOKEN;

// 🔧 METTI QUI I TUOI ID
const CLIENT_ID = "1496121857252921414";
const GUILD_ID = "1496119913000206447";
const CHANNEL_ID = "1496119944348307580";
const FATTURE_CHANNEL_ID = "1496125333500465162";
const ADMIN_ROLE = "1496122762354229299";

// DATABASE
let data = {};
let inServizio = new Set();

// TEMPO
function formatTime(ms = 0) {
  let sec = Math.floor(ms / 1000);
  let g = Math.floor(sec / 86400);
  sec %= 86400;
  let h = Math.floor(sec / 3600);
  sec %= 3600;
  let m = Math.floor(sec / 60);
  let s = sec % 60;
  return `${g}g ${h}h ${m}m ${s}s`;
}

// PERMESSI
function isAdmin(member) {
  return member.roles.cache.has(ADMIN_ROLE);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// READY
client.once(Events.ClientReady, async () => {
  console.log(`Online: ${client.user.tag}`);

  // CARTELLINO
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('timbra').setLabel('🟢 Timbra').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('stimbra').setLabel('🔴 Stimbra').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('info').setLabel('📊 Info').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('servizio').setLabel('👮 In servizio').setStyle(ButtonStyle.Secondary)
  );

  const ch = await client.channels.fetch(CHANNEL_ID);
  await ch.send({ content: "**📋 CARTELLINO**", components: [row] });

  // MULTE
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('multa').setLabel('💸 Multa').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('fattura').setLabel('🧾 Fattura').setStyle(ButtonStyle.Primary)
  );

  const ch2 = await client.channels.fetch(FATTURE_CHANNEL_ID);
  await ch2.send({ content: "**💼 MULTE / FATTURE**", components: [row2] });
});

// INTERAZIONI
client.on(Events.InteractionCreate, async interaction => {

  // BOTTONI
  if (interaction.isButton()) {
    const id = interaction.user.id;

    if (!data[id]) data[id] = { totale: 0, start: null, multe: [], fatture: [] };

    if (interaction.customId === "timbra") {
      if (data[id].start)
        return interaction.reply({ content: "Già in servizio", ephemeral: true });

      data[id].start = Date.now();
      inServizio.add(id);
      return interaction.reply({ content: "Timbrato", ephemeral: true });
    }

    if (interaction.customId === "stimbra") {
      if (!data[id].start)
        return interaction.reply({ content: "Non in servizio", ephemeral: true });

      const durata = Date.now() - data[id].start;
      data[id].totale += durata;
      data[id].start = null;
      inServizio.delete(id);

      return interaction.reply({ content: `Turno: ${formatTime(durata)}`, ephemeral: true });
    }

    if (interaction.customId === "info") {
      let totale = data[id].totale;
      if (data[id].start) totale += Date.now() - data[id].start;

      return interaction.reply({
        content: `Ore: ${formatTime(totale)}
Multe: ${data[id].multe.length}
Fatture: ${data[id].fatture.length}`,
        ephemeral: true
      });
    }

    if (interaction.customId === "servizio") {
      const lista = [...inServizio].map(x => `<@${x}>`).join("\n") || "Nessuno";
      return interaction.reply({ content: lista, ephemeral: true });
    }

    // MULTE
    if (interaction.customId === "multa" || interaction.customId === "fattura") {

      if (!isAdmin(interaction.member))
        return interaction.reply({ content: "No permesso", ephemeral: true });

      const modal = new ModalBuilder()
        .setCustomId(interaction.customId)
        .setTitle("Compila");

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('utente').setLabel("Tag utente").setStyle(TextInputStyle.Short)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('motivo').setLabel("Motivo").setStyle(TextInputStyle.Paragraph)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('importo').setLabel("Importo").setStyle(TextInputStyle.Short)
        )
      );

      return interaction.showModal(modal);
    }
  }

  // MODAL
  if (interaction.isModalSubmit()) {
    const targetId = interaction.fields.getTextInputValue('utente').replace(/[<@!>]/g, "");
    const motivo = interaction.fields.getTextInputValue('motivo');
    const importo = parseInt(interaction.fields.getTextInputValue('importo'));

    if (!data[targetId]) data[targetId] = { totale: 0, start: null, multe: [], fatture: [] };

    const entry = { motivo, importo };

    if (interaction.customId === "multa") data[targetId].multe.push(entry);
    else data[targetId].fatture.push(entry);

    return interaction.reply({ content: `Registrato per <@${targetId}>`, ephemeral: true });
  }

  // COMANDI
  if (interaction.isChatInputCommand()) {

    const userId = interaction.user.id;

    if (interaction.commandName === "info") {
      let u = data[userId] || { totale: 0, multe: [], fatture: [] };

      return interaction.reply(`Ore: ${formatTime(u.totale)}
Multe: ${u.multe.length}
Fatture: ${u.fatture.length}`);
    }

    if (!isAdmin(interaction.member))
      return interaction.reply({ content: "No permesso", ephemeral: true });

    if (interaction.commandName === "scheda") {
      const user = interaction.options.getUser("utente");
      let d = data[user.id] || { totale: 0, multe: [], fatture: [] };

      return interaction.reply(`
${user}
Ore: ${formatTime(d.totale)}
Multe: ${d.multe.length}
Fatture: ${d.fatture.length}
`);
    }
  }
});

// SLASH COMMANDS
const commands = [
  new SlashCommandBuilder().setName("info").setDescription("Le tue stats"),
  new SlashCommandBuilder().setName("scheda").setDescription("Scheda").addUserOption(o => o.setName("utente").setRequired(true))
];

const rest = new REST({ version: '10' }).setToken(TOKEN);

(async () => {
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
})();

client.login(TOKEN);