const { EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "recruter",
    description: "Donne le rôle Stagiaire.",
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

            const roleId = config.Roles_DCC.Stagiaire;
            const role = interaction.guild.roles.cache.get(roleId);
            const membre = interaction.options.getMember("qui");

            if (!role) {
                return repondreEtEffacer(interaction, "❌ Le rôle Stagiaire est introuvable sur ce serveur.");
            }

            if (!membre) {
                return repondreEtEffacer(interaction, "❌ Cette personne n'est pas sur le serveur.");
            }

            if (membre.user.bot) {
                return repondreEtEffacer(interaction, "❌ Tu ne peux pas recruter un bot.");
            }

            if (membre.roles.cache.has(roleId)) {
                return repondreEtEffacer(interaction, `❌ ${membre.displayName} a déjà le rôle **${role.name}**.`);
            }

            if (!role.editable) {
                return repondreEtEffacer(interaction, "❌ Je ne peux pas gérer ce rôle (il est au-dessus du mien).");
            }

            await membre.roles.add(role);

            // ─── Log dans le salon logs du serveur DCC ───────────────────────
            const salonLogs = interaction.guild.channels.cache.get(config.DCC.Logs);

            if (salonLogs) {
                const embedLogs = new EmbedBuilder()
                    .setTitle(interaction.guild.name)
                    .setColor("Green")
                    .setDescription(`${membre} est passé <@&${roleId}> par <@${interaction.user.id}> !`)
                    .setTimestamp();

                try {
                    await salonLogs.send({ embeds: [embedLogs], allowedMentions: { parse: [] } });
                } catch (err) {
                    console.error("⚠️ Impossible d'envoyer le log /recruter :", err.message);
                }
            } else {
                console.log("Le salon config.DCC.Logs est introuvable.");
            }

            await repondreEtEffacer(interaction, `✅ ${membre} a reçu le rôle **${role.name}** !`);

        } catch (err) {
            console.error("Erreur /recruter :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur est survenue lors de l'attribution du rôle.");
        }
    }
};