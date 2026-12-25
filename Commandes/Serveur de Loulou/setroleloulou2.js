const Discord = require("discord.js");
const config = require("../../config");
const fs = require("fs");
const path = require("path");
const { logOwner, embedLog } = require("../../Utils/logger");

// Fichier séparé de /role pour ne pas mélanger les deux sauvegardes
const SAUVEGARDE_PATH = path.join(__dirname, "..", "..", "roleMessageSetroleLoulou2.json");

// ─── Boutons de rôles (clés de config.Roles_Loulou) ─────────────────────────────
const ROLES = [
    { id: "Visiteur", label: "Visiteur", style: Discord.ButtonStyle.Primary },
    { id: "Entreprise_externe", label: "Entreprise externe", style: Discord.ButtonStyle.Secondary },
];

const customId = (r) => `SetroleLoulou2_${r.id}`;

// ─── Règlement ───────────────────────────────────────────────────────────────
const REGLEMENT = `
Cela te permettra de recevoir le role
`.trim();

// ─── Sauvegarde (un message par serveur) ─────────────────────────────────────
function lireSauvegarde() {
    try {
        if (!fs.existsSync(SAUVEGARDE_PATH)) return {};
        return JSON.parse(fs.readFileSync(SAUVEGARDE_PATH, "utf-8"));
    } catch {
        return {};
    }
}

function ecrireSauvegarde(data) {
    fs.writeFileSync(SAUVEGARDE_PATH, JSON.stringify(data, null, 2));
}

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// ─── Embed et boutons ────────────────────────────────────────────────────────
function buildEmbed(guild) {
    const liste = ROLES
        .map(r => `<@&${config.Roles_Loulou[r.id]}>`)
        .join("\n");

    return new Discord.EmbedBuilder()
        //.setTitle("📜 Règlement")
        .setThumbnail(guild.iconURL({ size: 512 }))
        .setDescription(`${REGLEMENT}\n\n**Choisis ton rôle :**\n${liste}`)
        .setColor("#2b2d31");
}

function buildButtons() {
    return new Discord.ActionRowBuilder().addComponents(
        ROLES.map(r =>
            new Discord.ButtonBuilder()
                .setCustomId(customId(r))
                .setLabel(`${r.label}`)
                .setStyle(r.style)
        )
    );
}

// ─── Collector sur un message ────────────────────────────────────────────────
function attachCollector(client, msg) {
    const collector = msg.createMessageComponentCollector({
        componentType: Discord.ComponentType.Button,
    });

    collector.on("collect", async (interaction) => {
        const role = ROLES.find(r => customId(r) === interaction.customId);
        if (!role) return;

        await interaction.deferReply({ flags: Discord.MessageFlags.Ephemeral }).catch(() => {});

        const repondre = (content) => interaction.editReply({ content }).catch(() => {});
        const effacerApres = () => setTimeout(() => interaction.deleteReply().catch(() => {}), 5000);

        try {
            const roleId = config.Roles_Loulou[role.id];
            const roleCible = interaction.guild.roles.cache.get(roleId);

            if (!roleCible) {
                await repondre("❌ Le rôle est introuvable.");
                return effacerApres();
            }

            if (!roleCible.editable) {
                await repondre("❌ Je ne peux pas gérer ce rôle (il est au-dessus du mien).");
                return effacerApres();
            }

            const aDejaLeRole = interaction.member.roles.cache.has(roleId);

            if (aDejaLeRole) {
                await interaction.member.roles.remove(roleCible);
                await repondre(`❌ Le rôle **${roleCible.name}** t'a été retiré.`);
            } else {
                await interaction.member.roles.add(roleCible);
                await repondre(`✅ Tu as maintenant le rôle **${roleCible.name}**`);
            }

            effacerApres();

            await logOwner(client, embedLog(aDejaLeRole ? "❌ Rôle retiré" : "✅ Rôle pris", aDejaLeRole ? "Red" : "Green", [
                { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                { name: "👤 Membre", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "🏷️ Rôle", value: roleCible.name, inline: true },
            ]));

        } catch (err) {
            console.error("Erreur rôle (SetroleLoulou2) :", err);
            await repondre("❌ Impossible de modifier tes rôles.");
            effacerApres();
        }
    });
}

// ─── Restaure les collectors au démarrage du bot ─────────────────────────────
// Retourne la liste des résultats : [{ serveur, ok, erreur }]
async function restoreCollector(client) {
    const data = lireSauvegarde();
    const resultats = [];

    for (const [guildId, { messageId, channelId }] of Object.entries(data)) {
        const nom = client.guilds.cache.get(guildId)?.name ?? guildId;

        try {
            const salon = await client.channels.fetch(channelId);
            const msg = await salon.messages.fetch(messageId);

            attachCollector(client, msg);
            //console.log(`✅ Collector SetroleLoulou2 restauré (${salon.guild?.name ?? nom}).`);
            resultats.push({ serveur: salon.guild?.name ?? nom, ok: true });
        } catch (err) {
            console.error(`❌ Impossible de restaurer le collector SetroleLoulou2 (${nom}) :`, err.message);
            resultats.push({ serveur: nom, ok: false, erreur: err.message });
        }
    }

    return resultats;
}

// ─── Commande ────────────────────────────────────────────────────────────────
module.exports = {
    name: "setroleloulou2",
    description: "Envoie la sélection de rôle.",
    permission: Discord.PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Administration",
    guilds: [config.Server.Loulou],
    restoreCollector,

    async run(client, interaction) {
        await interaction.deferReply({ flags: Discord.MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild || !interaction.channel) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            const msg = await interaction.channel.send({
                embeds: [buildEmbed(interaction.guild)],
                components: [buildButtons()],
            });

            // Sauvegarde l'ID du message pour le restaurer après un redémarrage
            const data = lireSauvegarde();
            data[interaction.guild.id] = { messageId: msg.id, channelId: msg.channelId };
            ecrireSauvegarde(data);

            attachCollector(client, msg);

            await logOwner(client, embedLog("📨 Règlement envoyé", "Blue", [
                { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                { name: "🛠️ Administrateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "📍 Salon", value: `<#${msg.channelId}>`, inline: true },
            ]));

            await repondreEtEffacer(interaction, "✅ Règlement envoyé.");
        } catch (err) {
            console.error("Erreur /setroleloulou2 :", err);

            await logOwner(client, embedLog("⚠️ /setroleloulou2 — échec", "Orange", [
                { name: "🏠 Serveur", value: interaction.guild ? `${interaction.guild.name}\n\`${interaction.guild.id}\`` : "Inconnu", inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));

            await repondreEtEffacer(interaction, "❌ Impossible d'envoyer le message (vérifie mes permissions dans ce salon).");
        }
    },
};