const { EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");
const { logOwner, embedLog } = require("../../Utils/logger");

const divisions = Object.keys(config.division);

// Met la première lettre en majuscule
const capitaliser = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// Le membre peut-il faire pinguer ce rôle ?
function peutPinguer(interaction, role) {
    if (role.id === interaction.guild.id) return false; // @everyone
    if (role.managed) return false;                     // rôle de bot / intégration
    if (role.mentionable) return true;
    return interaction.memberPermissions?.has(PermissionFlagsBits.MentionEveryone) ?? false;
}

module.exports = {
    name: "division",
    description: "Annonce l'ouverture d'une division",
    permission: "Aucune",
    dm: false,
    category: "Administration",

    options: [
        {
            type: "string",
            name: "nom",
            description: "Choisir une division",
            required: true,
            autocomplete: true
        },
        {
            type: "string",
            name: "role",
            description: "Rôle à pinguer (facultatif)",
            required: false,
            autocomplete: true
        }
    ],

    // ─── Autocomplétion : divisions et rôles ─────────────────────────────────
    async autocomplete(client, interaction) {
        try {
            const focused = interaction.options.getFocused(true);
            const recherche = focused.value.toLowerCase();

            // Liste des divisions
            if (focused.name === "nom") {
                const choix = divisions
                    .filter(div => div.toLowerCase().startsWith(recherche))
                    .slice(0, 25)
                    .map(div => ({ name: capitaliser(div), value: div }));

                return await interaction.respond(choix);
            }

            // Liste des rôles pingables du serveur
            if (focused.name === "role") {
                if (!interaction.guild) return await interaction.respond([]);

                const choix = interaction.guild.roles.cache
                    .filter(r => peutPinguer(interaction, r) && r.name.toLowerCase().includes(recherche))
                    .sort((a, b) => b.position - a.position)
                    .first(25)
                    .map(r => ({ name: r.name.slice(0, 100), value: r.id }));

                return await interaction.respond(choix);
            }

            await interaction.respond([]);
        } catch (err) {
            if (err.code === 10062) return; // interaction expirée, on ignore
            console.error("⚠️ Erreur autocomplete /division :", err.message);
        }
    },

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild || !interaction.channel) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            const choix = interaction.options.getString("nom").trim();
            const roleId = interaction.options.getString("role")?.trim() || null;
            const imageUrl = config.division[choix];

            if (!imageUrl) {
                return repondreEtEffacer(interaction, `❌ Division \`${choix}\` introuvable.`);
            }

            // ─── Vérification du rôle à pinguer (facultatif) ─────────────────
            let role = null;
            if (roleId) {
                role = interaction.guild.roles.cache.get(roleId);

                if (!role) {
                    return repondreEtEffacer(interaction, "❌ Rôle introuvable : choisis un rôle dans la liste proposée.");
                }

                if (!peutPinguer(interaction, role)) {
                    return repondreEtEffacer(interaction, "❌ Tu ne peux pas faire pinguer ce rôle.");
                }
            }

            const nom = capitaliser(choix);

            const embed = new EmbedBuilder()
                .setTitle(`📢 Division ouverte : ${nom}`)
                .setImage(imageUrl)
                .setColor(0x00AE86);

            // ─── Message public dans le salon ────────────────────────────────
            try {
                await interaction.channel.send({
                    content: role ? `<@&${role.id}>` : undefined,
                    embeds: [embed],
                    allowedMentions: role ? { roles: [role.id] } : { parse: [] }
                });
            } catch (err) {
                console.error("Erreur /division :", err);

                await logOwner(client, embedLog("⚠️ /division — échec", "Orange", [
                    { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]));

                return repondreEtEffacer(interaction, "❌ Impossible d'envoyer le message (vérifie mes permissions dans ce salon).");
            }

            // ─── Log en MP ───────────────────────────────────────────────────
            await logOwner(client, embedLog("📢 Division ouverte", "Green", [
                { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: false },
                { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "🏷️ Division", value: nom, inline: true },
                { name: "📍 Salon", value: `<#${interaction.channel.id}>`, inline: true },
                { name: "🔔 Rôle pingé", value: role ? `${role.name}\n\`${role.id}\`` : "Aucun", inline: true },
            ]));

            await repondreEtEffacer(
                interaction,
                `✅ Division **${nom}** annoncée${role ? ` (ping : **${role.name}**)` : ""}.`
            );

        } catch (err) {
            console.error("Erreur inattendue /division :", err);

            await logOwner(client, embedLog("❌ /division — erreur inattendue", "Red", [
                { name: "🏠 Serveur", value: interaction.guild ? `${interaction.guild.name}\n\`${interaction.guild.id}\`` : "Inconnu", inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));

            await repondreEtEffacer(interaction, "❌ Une erreur est survenue.");
        }
    }
};