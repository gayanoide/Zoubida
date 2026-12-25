const { MessageFlags } = require("discord.js");
const config = require("../../config");
const { logOwner, embedLog } = require("../../Utils/logger");

// Compare deux ID en texte (évite les soucis si Owner_ID est écrit sans guillemets)
function estProprietaireBot(userId) {
    return String(userId) === String(config.Owner_ID);
}

module.exports = {
    name: "leave",
    description: "Fait quitter un serveur au bot (propriétaire du bot uniquement).",
    permission: "Aucune",
    dm: true,
    category: "Owner",
    options: [
        {
            type: "string",
            name: "serveur",
            description: "Serveur à quitter",
            required: true,
            autocomplete: true
        },
        {
            type: "boolean",
            name: "redemarrer",
            description: "Redémarrer le bot après avoir quitté le serveur ?",
            required: false
        },
    ],

    // ─── Autocomplétion : liste des serveurs du bot ──────────────────────────
    async autocomplete(client, interaction) {
        try {
            if (!estProprietaireBot(interaction.user.id)) {
                return await interaction.respond([]);
            }

            const recherche = interaction.options.getFocused().toLowerCase().trim();

            const choix = [...client.guilds.cache.values()]
                .filter(g =>
                    recherche.length === 0 ||
                    g.name.toLowerCase().includes(recherche) ||
                    g.id.includes(recherche)
                )
                .slice(0, 25)
                .map(g => ({
                    name: `${g.name} (${g.memberCount} membres)`.slice(0, 100),
                    value: g.id
                }));

            await interaction.respond(choix);
        } catch (err) {
            console.error("⚠️ Erreur autocomplete /leave :", err.message);
        }
    },

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        const repondre = (contenu) => interaction.editReply({ content: contenu }).catch(() => {});

        try {
            if (!estProprietaireBot(interaction.user.id)) {
                await logOwner(client, embedLog("❌ /leave — tentative refusée", "Orange", [
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                    { name: "📍 Lancée depuis", value: interaction.guild ? `${interaction.guild.name}\n\`${interaction.guild.id}\`` : "Message privé", inline: true },
                ]));
                return repondre("❌ Cette commande est réservée au propriétaire du bot.");
            }

            const guildId = interaction.options.getString("serveur").trim();
            const redemarrer = interaction.options.getBoolean("redemarrer") ?? false;
            const guild = client.guilds.cache.get(guildId);

            if (!guild) {
                return repondre("❌ Serveur introuvable : choisis un serveur dans la liste proposée.");
            }

            // ─── Infos récupérées AVANT de quitter le serveur ────────────────
            const nom = guild.name;
            const membres = guild.memberCount;
            const creation = Math.floor(guild.createdTimestamp / 1000);
            const proprietaire = await guild.fetchOwner().catch(() => null);
            const lieu = interaction.guild
                ? `${interaction.guild.name} (${interaction.guild.id})`
                : "Message privé";

            // ─── Départ du serveur ───────────────────────────────────────────
            try {
                await guild.leave();
            } catch (err) {
                console.error("Erreur leave :", err);

                await logOwner(client, embedLog("⚠️ Échec — /leave", "Orange", [
                    { name: "🏠 Serveur", value: `${nom}\n\`${guildId}\``, inline: false },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]));

                return repondre("❌ Impossible de quitter ce serveur.");
            }

            // ─── Nettoyage de la base de données ─────────────────────────────
            client.db.query("DELETE FROM server WHERE guild = ?", [guildId], (err) => {
                if (err) console.error("Erreur DELETE server :", err.message);
            });
            client.db.query("DELETE FROM privatevoc WHERE guildID = ?", [guildId], (err) => {
                if (err) console.error("Erreur DELETE privatevoc :", err.message);
            });

            console.log(`👋 Le bot a quitté le serveur : ${nom} (${guildId})`);

            // ─── Log en MP ───────────────────────────────────────────────────
            await logOwner(client, embedLog("👋 Le bot a quitté un serveur", "Red", [
                { name: "🏠 Serveur", value: `${nom}\n\`${guildId}\``, inline: false },
                { name: "👥 Membres", value: `${membres}`, inline: true },
                { name: "👑 Propriétaire du serveur", value: proprietaire ? `${proprietaire.user.username}\n\`${proprietaire.id}\`` : "Inconnu", inline: true },
                { name: "📅 Serveur créé", value: `<t:${creation}:D>`, inline: true },
                { name: "🛠️ Commande lancée par", value: `<@${interaction.user.id}>`, inline: true },
                { name: "📍 Lancée depuis", value: lieu, inline: true },
                { name: "🔄 Redémarrage", value: redemarrer ? "Oui" : "Non", inline: true },
            ]));

            if (!redemarrer) {
                return repondre(`✅ J'ai quitté le serveur **${nom}**.`);
            }

            await repondre(`✅ J'ai quitté le serveur **${nom}**.\n🔄 Redémarrage du bot en cours...`);

            console.log("🔄 Redémarrage demandé par le propriétaire.");
            setTimeout(() => process.exit(1), 2000);

        } catch (err) {
            console.error("Erreur inattendue /leave :", err);
            await repondre("❌ Une erreur inattendue est survenue.");
        }
    }
};