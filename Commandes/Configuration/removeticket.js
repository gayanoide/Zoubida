const { PermissionFlagsBits, MessageFlags } = require("discord.js");
const { logOwner, embedLog } = require("../../Utils/logger");
const { getConfig, requete } = require("../../Fonctions/ticket");

// ─── Répond puis supprime le message après quelques secondes ─────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content, allowedMentions: { parse: [] } }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "removeticket",
    description: "Désactiver le système de tickets sur ce serveur.",
    dm: false,
    category: "Configuration",
    permission: PermissionFlagsBits.ViewAuditLog,

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        const guild = interaction.guild;
        const infosServeur = guild ? `${guild.name}\n\`${guild.id}\`` : "Inconnu";

        try {
            if (!guild) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            // ─── Vérification des permissions ────────────────────────────────
            if (!interaction.memberPermissions?.has(PermissionFlagsBits.ViewAuditLog)) {
                await logOwner(client, embedLog("❌ /removeticket — permission refusée", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})\n\`${interaction.user.id}\``, inline: true },
                ]));
                return repondreEtEffacer(interaction, "❌ Tu n'as pas la permission d'utiliser cette commande.");
            }

            const row = await getConfig(client, guild.id);
            if (!row) {
                return repondreEtEffacer(interaction, "ℹ️ Le système de tickets n'est pas configuré sur ce serveur.");
            }

            // ─── Suppression du message d'ouverture ──────────────────────────
            if (row.panelMessageID) {
                const salon = guild.channels.cache.get(row.panelChannelID);
                const message = await salon?.messages.fetch(row.panelMessageID).catch(() => null);
                await message?.delete().catch(() => {});
            }

            await requete(client, "DELETE FROM ticket_config WHERE guildID = ?", [guild.id]);

            const [{ n }] = await requete(
                client,
                "SELECT COUNT(*) AS n FROM tickets WHERE guildID = ? AND statut = 'ouvert'",
                [guild.id]
            );

            await logOwner(client, embedLog("🎫 Tickets désactivés", "Orange", [
                { name: "🏠 Serveur", value: infosServeur, inline: false },
                { name: "👤 Administrateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
                { name: "📂 Tickets encore ouverts", value: String(n), inline: true },
            ]));

            return repondreEtEffacer(
                interaction,
                `✅ Système de tickets désactivé : le message d'ouverture a été supprimé.` +
                (n > 0
                    ? `\n\nℹ️ ${n} ticket(s) encore ouvert(s) : ils restent fermables par leur créateur ou par les membres qui ont la permission « Gérer les salons ».`
                    : ""),
                n > 0 ? 10000 : 5000
            );

        } catch (err) {
            console.error("Erreur inattendue /removeticket :", err);

            await logOwner(client, embedLog("❌ /removeticket — erreur inattendue", "Red", [
                { name: "🏠 Serveur", value: infosServeur, inline: true },
                { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));
            return repondreEtEffacer(interaction, "❌ Une erreur est survenue.");
        }
    }
};
