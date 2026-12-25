const { EmbedBuilder, MessageFlags } = require("discord.js");
const config = require("../../config");

// Verrou : empêche deux diffusions simultanées (évite les DM en double)
let diffusionEnCours = false;

module.exports = {
    name: "besoin",
    description: "Demande de renfort",
    dm: false,
    category: "Taxi (Downtown Cab Co)",

    async run(client, interaction) {
        if (diffusionEnCours) {
            return interaction.reply({
                content: "⏳ Une demande de renfort est déjà en cours d'envoi, patiente quelques instants.",
                flags: MessageFlags.Ephemeral
            }).catch(() => {});
        }
        diffusionEnCours = true;

        try {
            const guild = interaction.guild;

            // Répondre immédiatement pour éviter l'expiration de l'interaction
            await interaction.reply({
                content: "Réfléchis...",
                flags: MessageFlags.Ephemeral
            });

            // Groupe de rôles défini dans config.js (RolesEntreprise)
            if (!Array.isArray(config.RolesEntreprise)) {
                console.error("[besoin] config.RolesEntreprise est introuvable dans config.js.");
                return await interaction.editReply({
                    content: "❌ La liste des rôles à notifier (RolesEntreprise) est absente de la config."
                });
            }

            // Récupérer tous les membres du serveur
            await guild.members.fetch();

            // Garde uniquement les rôles présents sur le serveur
            const roleIds = config.RolesEntreprise.filter((id) => {
                if (!id || !guild.roles.cache.has(id)) {
                    console.warn(`[besoin] Rôle ${id} introuvable sur le serveur, ignoré.`);
                    return false;
                }
                return true;
            });

            if (roleIds.length === 0) {
                return await interaction.editReply({
                    content: "❌ Aucun des rôles à notifier n'a été trouvé."
                });
            }

            // Membres ayant au moins un des rôles (bots exclus)
            const membersToDM = guild.members.cache.filter(
                (member) => !member.user.bot && roleIds.some((id) => member.roles.cache.has(id))
            );

            if (membersToDM.size === 0) {
                return await interaction.editReply({
                    content: "❌ Aucun membre ne possède ces rôles."
                });
            }

            // ─── Embeds ──────────────────────────────────────────────────────
            // Embed envoyé en MP
            const dmEmbed = new EmbedBuilder()
                .setColor("#d6c100")
                .setTitle(guild.name)
                .setDescription("Il n'y a pas assez de chauffeurs en service, et pas mal de clients sur la centrale !")
                .setThumbnail(guild.iconURL())
                .setFooter({ text: guild.name, iconURL: guild.iconURL() });

            // Embed envoyé dans les logs
            const logsEmbed = new EmbedBuilder()
                .setColor("#d6c100")
                .setTitle(guild.name)
                .setDescription(`<@${interaction.user.id}> a demandé de l'aide !`);

            // ─── Envoi des DM ────────────────────────────────────────────────
            let successCount = 0;
            let failCount = 0;

            for (const [, member] of membersToDM) {
                try {
                    await member.send({ embeds: [dmEmbed] });
                    successCount++;
                } catch {
                    console.log(`Impossible d'envoyer un MP à ${member.user.tag}`);
                    failCount++;
                }
            }

            // ─── Salon des logs ──────────────────────────────────────────────
            const logsChannel = client.channels.cache.get(config.DCC.Logs);
            if (logsChannel) {
                await logsChannel.send({ embeds: [logsEmbed] });
            } else {
                console.log(`Salon de logs avec l'ID ${config.DCC.Logs} introuvable.`);
            }

            // ─── Confirmation ────────────────────────────────────────────────
            await interaction.editReply({
                content: `✅ Notifications envoyées !\n✅ ${successCount} DM réussi(s)\n❌ ${failCount} DM échoué(s)`
            });

        } catch (err) {
            if (err.code === 10062) {
                console.warn("[besoin] Interaction expirée ou déjà prise en charge (10062) : aucune notification envoyée.");
                return;
            }

            console.error(err);
            const errorMessage = "❌ Une erreur est survenue lors de l'exécution de la commande.";

            if (interaction.deferred || interaction.replied) {
                await interaction.editReply({ content: errorMessage }).catch(() => {});
            } else {
                await interaction.reply({ content: errorMessage, flags: MessageFlags.Ephemeral }).catch(() => {});
            }
        } finally {
            diffusionEnCours = false;
        }
    }
};