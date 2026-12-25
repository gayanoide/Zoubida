const Discord = require("discord.js");
const config = require("../../config");
const fs = require("fs");
const path = require("path");
const { logOwner, embedLog } = require("../../Utils/logger");

// Fichier séparé de /role pour ne pas mélanger les deux sauvegardes
const SAUVEGARDE_PATH = path.join(__dirname, "..", "..", "roleMessageSetrole.json");

// ─── Boutons de rôles (clés de config.Roles_TCF) ─────────────────────────────
const ROLES = [
    { id: "Membre", emoji: "✅", label: "Membre", style: Discord.ButtonStyle.Primary },
    { id: "Postulant", emoji: "🚖", label: "Devenir chauffeur", style: Discord.ButtonStyle.Secondary },
];

const customId = (r) => `setrole_${r.id}`;

// ─── Règlement ───────────────────────────────────────────────────────────────
const REGLEMENT = `
**Règle n°1 :** Il faut être âgé de 17 ans minimum pour intégrer la T-C-F.

**Règle n°2 :** Les chauffeurs et chauffeuses découvrant le métier seront tous formés.

**Règle n°3 :** Le respect est obligatoire.

**Règle n°4 :** La moindre des choses est de dire « bonjour » quand on se rencontre sur la route.

**Règle n°5 :** Toutes les idées de convoi sont les bienvenues.

**Règle n°6 :** Nous vous demanderons un minimum de maturité sur la route.

**Règle n°7 :** Nous vous demanderons aussi de rouler un maximum RP.

**Règle n°8 :** La solidarité est la base au sein de la T-C-F.

**Règle n°9 :** En ce qui concerne la vie privée (en vocal, en direct ou autre), nous vous demanderons d'avoir le respect le plus total, et ce malgré tout ce qui pourrait se passer au sein de l'entreprise.

- Tout manquement à ce règlement sera sanctionné en fonction du degré de la faute commise.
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
        .map(r => `${r.emoji} <@&${config.Roles_Jerem[r.id]}>`)
        .join("\n");

    return new Discord.EmbedBuilder()
        .setTitle("📜 Règlement")
        .setThumbnail(guild.iconURL({ size: 512 }))
        .setDescription(`${REGLEMENT}\n\n**Choisis ton rôle :**\n${liste}`)
        .setColor("#2b2d31");
}

function buildButtons() {
    return new Discord.ActionRowBuilder().addComponents(
        ROLES.map(r =>
            new Discord.ButtonBuilder()
                .setCustomId(customId(r))
                .setLabel(`${r.emoji} ${r.label}`)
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
            const roleId = config.Roles_Jerem[role.id];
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
            console.error("Erreur rôle (setrole) :", err);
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
            //console.log(`✅ Collector setrole restauré (${salon.guild?.name ?? nom}).`);
            resultats.push({ serveur: salon.guild?.name ?? nom, ok: true });
        } catch (err) {
            console.error(`❌ Impossible de restaurer le collector setrole (${nom}) :`, err.message);
            resultats.push({ serveur: nom, ok: false, erreur: err.message });
        }
    }

    return resultats;
}

// ─── Commande ────────────────────────────────────────────────────────────────
module.exports = {
    name: "setrole",
    description: "Envoie le règlement avec la sélection de rôle.",
    permission: Discord.PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Administration",
    guilds: [config.Server.Jerem],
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
            console.error("Erreur /setrole :", err);

            await logOwner(client, embedLog("⚠️ /setrole — échec", "Orange", [
                { name: "🏠 Serveur", value: interaction.guild ? `${interaction.guild.name}\n\`${interaction.guild.id}\`` : "Inconnu", inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));

            await repondreEtEffacer(interaction, "❌ Impossible d'envoyer le message (vérifie mes permissions dans ce salon).");
        }
    },
};