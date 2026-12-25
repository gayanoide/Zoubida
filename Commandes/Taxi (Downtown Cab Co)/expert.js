const { EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "expert",
    description: "Passe un Chauffeur au rôle Chauffeur expert.",
    permission: PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],
    options: [
        {
            type: "user",
            name: "qui",
            description: "Qui ?",
            required: true,
            autocomplete: false
        },
    ],

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }
            
            const roleChauffeur = interaction.guild.roles.cache.get(config.Roles_DCC.Chauffeur);
            const roleConfirmer = interaction.guild.roles.cache.get(config.Roles_DCC.Confirmer);
            const membre = interaction.options.getMember("qui");

            if (!roleChauffeur) {
                return repondreEtEffacer(interaction, "❌ Le rôle Chauffeur est introuvable sur ce serveur.");
            }

            if (!roleConfirmer) {
                return repondreEtEffacer(interaction, "❌ Le rôle Expert est introuvable sur ce serveur.");
            }

            if (!membre) {
                return repondreEtEffacer(interaction, "❌ Cette personne n'est pas sur le serveur.");
            }

            if (membre.user.bot) {
                return repondreEtEffacer(interaction, "❌ Tu ne peux pas promouvoir un bot.");
            }

            if (membre.roles.cache.has(roleConfirmer.id)) {
                return repondreEtEffacer(interaction, `❌ ${membre.displayName} a déjà le rôle **${roleConfirmer.name}**.`);
            }

            if (!membre.roles.cache.has(roleChauffeur.id)) {
                return repondreEtEffacer(interaction, `❌ ${membre.displayName} n'a pas le rôle **${roleChauffeur.name}**.`);
            }

            if (!roleChauffeur.editable || !roleConfirmer.editable) {
                return repondreEtEffacer(interaction, "❌ Je ne peux pas gérer ces rôles (ils sont au-dessus du mien).");
            }

            // On ajoute d'abord le nouveau rôle, puis on retire l'ancien
            await membre.roles.add(roleConfirmer);
            await membre.roles.remove(roleChauffeur);

            // ─── Log dans le salon logs du serveur DCC ───────────────────────
            const salonLogs = interaction.guild.channels.cache.get(config.DCC.Logs);

            if (salonLogs) {
                const embedLogs = new EmbedBuilder()
                    .setTitle(interaction.guild.name)
                    .setColor("Green")
                    .setDescription(`${membre} est passé <@&${roleConfirmer.id}> par <@${interaction.user.id}> !`)
                    .setTimestamp();

                try {
                    await salonLogs.send({ embeds: [embedLogs], allowedMentions: { parse: [] } });
                } catch (err) {
                    console.error("⚠️ Impossible d'envoyer le log /expert :", err.message);
                }
            } else {
                console.log("Le salon config.DCC.Logs est introuvable.");
            }

            await repondreEtEffacer(interaction, `✅ ${membre} est passé **${roleConfirmer.name}** !`);

        } catch (err) {
            console.error("Erreur /expert :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur est survenue lors de la promotion.");
        }
    }
};