const Discord = require("discord.js");
const config = require("../../config");
const fs = require("fs");
const path = require("path");
const { logOwner, embedLog } = require("../../Utils/logger");

const ROLE_MESSAGE_PATH = path.join(__dirname, "..", "roleMessage.json");

// ─── Liste des rôles proposés ────────────────────────────────────────────────
const ROLES = [
    { id: "ets2",  emoji: "🚚", label: "ETS2",  style: Discord.ButtonStyle.Secondary },
    { id: "ats",   emoji: "🚛", label: "ATS",   style: Discord.ButtonStyle.Secondary },
    { id: "rdr",   emoji: "🐴", label: "RDR",   style: Discord.ButtonStyle.Secondary },
    { id: "fivem", emoji: "👌", label: "FiveM", style: Discord.ButtonStyle.Secondary },
    { id: "nsfw",  emoji: "🔞", label: "NSFW",  style: Discord.ButtonStyle.Danger },
    { id: "live",  emoji: "🟪", label: "Notif de live",  style: Discord.ButtonStyle.Primary },
];

// ─── Sauvegarde (un message par serveur) ─────────────────────────────────────
function lireSauvegarde() {
    try {
        if (!fs.existsSync(ROLE_MESSAGE_PATH)) return {};
        const data = JSON.parse(fs.readFileSync(ROLE_MESSAGE_PATH, "utf-8"));

        // Ancien format : { messageId, channelId } sans serveur → ignoré
        if (data.messageId) return {};
        return data;
    } catch {
        return {};
    }
}

function ecrireSauvegarde(data) {
    fs.writeFileSync(ROLE_MESSAGE_PATH, JSON.stringify(data, null, 2));
}

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// ─── Embed et boutons ────────────────────────────────────────────────────────

function buildEmbed(guild) {
    const description = ROLES
        .map(r => `${r.emoji} <@&${config.Roles[r.id]}>`)
        .join("\n");

    const embed = new Discord.EmbedBuilder()
        .setTitle("Choisis ton rôle :")
        .setDescription(description)
        .setColor("#2b2d31");

    const icon = guild.iconURL({ size: 512 });

    if (icon) {
        embed.setThumbnail(icon);
    }

    return embed;
}


function buildButtons() {
    const boutons = ROLES.map(r =>
        new Discord.ButtonBuilder()
            .setCustomId(r.id)
            .setLabel(`${r.emoji} ${r.label}`)
            .setStyle(r.style)
    );

    const lignes = [];

    for (let i = 0; i < boutons.length; i += 5) {
        lignes.push(
            new Discord.ActionRowBuilder().addComponents(
                boutons.slice(i, i + 5)
            )
        );
    }

    return lignes;
}

// ─── Collector sur un message ────────────────────────────────────────────────
function attachCollector(client, msg) {
    const collector = msg.createMessageComponentCollector({
        componentType: Discord.ComponentType.Button,
    });

    collector.on("collect", async (interaction) => {
        const role = ROLES.find(r => r.id === interaction.customId);
        if (!role) return;

        await interaction.deferReply({ flags: Discord.MessageFlags.Ephemeral }).catch(() => {});

        const repondre = (content) => interaction.editReply({ content }).catch(() => {});
        const effacerApres = () => setTimeout(() => interaction.deleteReply().catch(() => {}), 5000);

        try {
            const roleId = config.Roles[role.id];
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
            let action;

            if (aDejaLeRole) {
                await interaction.member.roles.remove(roleCible);
                await repondre(`❌ Le rôle **${roleCible.name}** t'a été retiré.`);
                action = "❌ Rôle retiré";
            } else {
                await interaction.member.roles.add(roleCible);
                await repondre(`✅ Tu as maintenant le rôle **${roleCible.name}**`);
                action = "✅ Rôle pris";
            }

            effacerApres();

            await logOwner(client, embedLog(`🎭 ${action}`, aDejaLeRole ? "Red" : "Green", [
                { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                { name: "👤 Membre", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "🏷️ Rôle", value: roleCible.name, inline: true },
            ]));

        } catch (err) {
            console.error("Erreur rôle :", err);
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
            //console.log(`✅ Collector de rôles restauré (${salon.guild?.name ?? nom}).`);
            resultats.push({ serveur: salon.guild?.name ?? nom, ok: true });
        } catch (err) {
            console.error(`❌ Impossible de restaurer le collector de rôles (${nom}) :`, err.message);
            resultats.push({ serveur: nom, ok: false, erreur: err.message });
        }
    }

    return resultats;
}

// ─── Commande ────────────────────────────────────────────────────────────────
module.exports = {
    name: "role",
    description: "Envoie l'embed de sélection de rôle",
    permission: Discord.PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Administration",
    restoreCollector,

    async run(client, interaction) {
        await interaction.deferReply({ flags: Discord.MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild || !interaction.channel) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            
            const msg = await interaction.channel.send({
                embeds: [buildEmbed(interaction.guild)],
                components: buildButtons(),
            });


            // Sauvegarde l'ID du message pour le restaurer après un redémarrage
            const data = lireSauvegarde();
            data[interaction.guild.id] = { messageId: msg.id, channelId: msg.channelId };
            ecrireSauvegarde(data);

            attachCollector(client, msg);

            await logOwner(client, embedLog("📨 Message de rôles envoyé", "Blue", [
                { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                { name: "🛠️ Administrateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "📍 Salon", value: `<#${msg.channelId}>`, inline: true },
            ]));

            await repondreEtEffacer(interaction, "✅ Message de sélection des rôles envoyé.");
        } catch (err) {
            console.error("Erreur /role :", err);

            await logOwner(client, embedLog("⚠️ /role — échec", "Orange", [
                { name: "🏠 Serveur", value: interaction.guild ? `${interaction.guild.name}\n\`${interaction.guild.id}\`` : "Inconnu", inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));

            await repondreEtEffacer(interaction, "❌ Impossible d'envoyer le message (vérifie mes permissions dans ce salon).");
        }
    },
};