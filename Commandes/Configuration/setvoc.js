const { ChannelType, PermissionFlagsBits, MessageFlags } = require("discord.js");
const { logOwner, embedLog } = require("../../Utils/logger");

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// ─── Requête SQL en Promise (paquet "mysql") ─────────────────────────────────
function requete(client, sql, params = []) {
    return new Promise((resolve, reject) => {
        client.db.query(sql, params, (err, result) => (err ? reject(err) : resolve(result)));
    });
}

module.exports = {
    name: "setvoc",
    description: "Définir les salons pour les vocaux privés.",
    dm: false,
    category: "Administration",
    permission: PermissionFlagsBits.ViewAuditLog,

    options: [
        {
            type: "string",
            name: "category",
            description: "La catégorie où seront créés les vocaux privés",
            required: true,
            autocomplete: true
        },
        {
            type: "string",
            name: "channel",
            description: "Le salon vocal de création",
            required: true,
            autocomplete: true
        }
    ],

    // ─── Autocomplétion : catégories et salons vocaux du serveur ─────────────
    async autocomplete(client, interaction) {
        try {
            const guild = interaction.guild;
            if (!guild) return await interaction.respond([]);

            const focused = interaction.options.getFocused(true);
            const recherche = focused.value.toLowerCase();

            let type;
            if (focused.name === "category") type = ChannelType.GuildCategory;
            else if (focused.name === "channel") type = ChannelType.GuildVoice;
            else return await interaction.respond([]);

            const choix = guild.channels.cache
                .filter(c => c.type === type && c.name.toLowerCase().includes(recherche))
                .first(25)
                .map(c => ({ name: c.name.slice(0, 100), value: c.id }));

            await interaction.respond(choix);
        } catch (err) {
            console.error("⚠️ Erreur autocomplete /setvoc :", err.message);
        }
    },

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        const infosServeur = interaction.guild
            ? `${interaction.guild.name}\n\`${interaction.guild.id}\``
            : "Inconnu";

        try {
            if (!interaction.guild) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            // ─── Vérification des permissions ────────────────────────────────
            if (!interaction.memberPermissions?.has(PermissionFlagsBits.ViewAuditLog)) {
                await logOwner(client, embedLog("❌ /setvoc — permission refusée", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})\n\`${interaction.user.id}\``, inline: true },
                    { name: "ℹ️ Détail", value: "A tenté d'utiliser `/setvoc` sans avoir la permission de voir les logs.", inline: false },
                ]));
                return repondreEtEffacer(interaction, "❌ Tu n'as pas la permission d'utiliser cette commande.");
            }

            const guildID = interaction.guild.id;
            const categoryID = interaction.options.getString("category").trim();
            const channelID = interaction.options.getString("channel").trim();

            const categorie = interaction.guild.channels.cache.get(categoryID);
            const salon = interaction.guild.channels.cache.get(channelID);

            // ─── Vérification des salons choisis ─────────────────────────────
            if (
                !categorie || categorie.type !== ChannelType.GuildCategory ||
                !salon || salon.type !== ChannelType.GuildVoice
            ) {
                await logOwner(client, embedLog("❌ /setvoc — configuration invalide", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                    { name: "📂 Catégorie saisie", value: categoryID, inline: false },
                    { name: "🔊 Salon saisi", value: channelID, inline: false },
                ]));
                return repondreEtEffacer(
                    interaction,
                    "❌ Choisis une catégorie et un salon vocal valides dans les listes proposées."
                );
            }

            // ─── Enregistrement en base ──────────────────────────────────────
            try {
                await requete(
                    client,
                    `INSERT INTO privatevoc (guildID, categoryID, channelID)
                     VALUES (?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                         categoryID = VALUES(categoryID),
                         channelID = VALUES(channelID)`,
                    [guildID, categoryID, channelID]
                );
            } catch (err) {
                console.error("Erreur DB /setvoc :", err);

                await logOwner(client, embedLog("❌ /setvoc — erreur SQL", "Red", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]));
                return repondreEtEffacer(interaction, "❌ Impossible d'enregistrer la configuration.");
            }

            await logOwner(client, embedLog("✅ Configuration des vocaux privés", "Green", [
                { name: "🏠 Serveur", value: infosServeur, inline: false },
                { name: "👤 Administrateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
                { name: "📂 Catégorie", value: `${categorie.name}\n\`${categoryID}\``, inline: true },
                { name: "🔊 Salon de création", value: `${salon.name}\n\`${channelID}\``, inline: true },
            ]));

            return repondreEtEffacer(
                interaction,
                `✅ Configuration enregistrée !\n\n` +
                `📂 Catégorie : <#${categoryID}>\n` +
                `🔊 Salon de création : <#${channelID}>`
            );

        } catch (err) {
            console.error("Erreur inattendue /setvoc :", err);

            await logOwner(client, embedLog("❌ /setvoc — erreur inattendue", "Red", [
                { name: "🏠 Serveur", value: infosServeur, inline: true },
                { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));
            return repondreEtEffacer(interaction, "❌ Une erreur est survenue.");
        }
    }
};