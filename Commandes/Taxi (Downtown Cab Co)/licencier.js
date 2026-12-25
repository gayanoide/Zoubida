
const { EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "licencier",
    description: "Licenciement",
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
        {
            type: "string",
            name: "pourquoi",
            description: "La raison ?",
            required: true,
            autocomplete: false
        },
    ],

    async run(client, interaction) {
        await interaction.deferReply({
            flags: MessageFlags.Ephemeral
        }).catch(() => {});

        try {
            if (!interaction.guild) {
                return repondreEtEffacer(
                    interaction,
                    "❌ Cette commande ne fonctionne que dans un serveur."
                );
            }

            // ─── Récupération des rôles DCC ──────────────────────────────────
            const roleStagiaire = interaction.guild.roles.cache.get(config.Roles_DCC.Stagiaire);
            const roleChauffeur = interaction.guild.roles.cache.get(config.Roles_DCC.Chauffeur);
            const roleConfirmer = interaction.guild.roles.cache.get(config.Roles_DCC.Confirmer);
            const roleFormateur = interaction.guild.roles.cache.get(config.Roles_DCC.Formateur);
            const roleResponsable = interaction.guild.roles.cache.get(config.Roles_DCC.Resp);

            const rolesDCC = [
                roleStagiaire,
                roleChauffeur,
                roleConfirmer,
                roleFormateur,
                roleResponsable
            ];

            // Vérifie que tous les rôles existent
            if (rolesDCC.some(role => !role)) {
                return repondreEtEffacer(
                    interaction,
                    "❌ Un ou plusieurs rôles de la DCC sont introuvables."
                );
            }

            // ─── Récupération du membre ──────────────────────────────────────
            const membre = interaction.options.getMember("qui");
            const raison = interaction.options.getString("pourquoi");

            if (!membre) {
                return repondreEtEffacer(
                    interaction,
                    "❌ Cette personne n'est pas sur le serveur."
                );
            }

            if (membre.user.bot) {
                return repondreEtEffacer(
                    interaction,
                    "❌ Tu ne peux pas licencier un bot."
                );
            }

            // ─── Vérification des rôles possédés ────────────────────────────
            const rolesPossedes = rolesDCC.filter(role =>
                membre.roles.cache.has(role.id)
            );

            if (rolesPossedes.length === 0) {
                return repondreEtEffacer(
                    interaction,
                    `❌ ${membre.displayName} ne possède aucun rôle de la DCC.`
                );
            }

            // ─── Vérification des permissions du bot ────────────────────────
            if (rolesPossedes.some(role => !role.editable)) {
                return repondreEtEffacer(
                    interaction,
                    "❌ Je ne peux pas gérer un ou plusieurs de ses rôles (ils sont au-dessus du mien)."
                );
            }

            

            // ─── Retrait des rôles DCC ──────────────────────────────────────
            await membre.roles.remove(rolesPossedes);

            // ─── Log dans le salon logs du serveur DCC ───────────────────────
            const salonLogs = interaction.guild.channels.cache.get(config.DCC.Logs);

            if (salonLogs && salonLogs.isTextBased()) {
                const embedLogs = new EmbedBuilder()
                    .setTitle(interaction.guild.name)
                    .setColor("Red")
                    .setDescription(
                        `${membre} a été licencié par <@${interaction.user.id}> !`
                    )
                    .addFields({
                        name: "Rôles retirés",
                        value: rolesPossedes.map(role => `• ${role.name}`).join("\n")
                    })
                    .addFields({
                        name: "Raison:",
                        value: `${raison}`
                    })
                    .setTimestamp();

                try {
                    await salonLogs.send({
                        embeds: [embedLogs],
                        allowedMentions: { parse: [] }
                    });
                } catch (err) {
                    console.error(
                        "⚠️ Impossible d'envoyer le log /licencier :",
                        err.message
                    );
                }
            } else {
                console.log("Le salon config.DCC.Logs est introuvable.");
            }

            // ─── Confirmation ───────────────────────────────────────────────
            await repondreEtEffacer(
                interaction,
                `✅ ${membre} a été licencié !`
            );

        } catch (err) {
            console.error("Erreur /licencier :", err);

            await repondreEtEffacer(
                interaction,
                "❌ Une erreur est survenue lors du licenciement."
            );
        }
    }
};
