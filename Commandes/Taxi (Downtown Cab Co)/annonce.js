const Discord = require("discord.js");
const { EmbedBuilder, MessageFlags } = require("discord.js");
const config = require("../../config");

// Longueur maximale de l'annonce (la description d'un embed est limitée à 4096)
const MAX_ANNONCE = 3900;

// Verrou : empêche deux diffusions simultanées (évite les DM en double)
let diffusionEnCours = false;

module.exports = {
    name: "annonce",
    description: "Faire une annonce personnalisée",
    permission: Discord.PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],
    options: [
        {
            type: "string",
            name: "pourquoi",
            description: "Que veux tu annoncer ?",
            required: true,
            autocomplete: false
        },
    ],

    async run(client, interaction) {
        if (diffusionEnCours) {
            return interaction.reply({
                content: "⏳ Une annonce est déjà en cours d'envoi, patiente quelques instants.",
                flags: MessageFlags.Ephemeral
            }).catch(() => {});
        }
        diffusionEnCours = true;

        try {
            const pourquoi = interaction.options.getString("pourquoi");
            const guild = interaction.guild;

            // Répondre immédiatement pour éviter l'expiration de l'interaction
            await interaction.reply({
                content: "Réfléchis...",
                flags: MessageFlags.Ephemeral
            });

            if (pourquoi.length > MAX_ANNONCE) {
                return await interaction.editReply({
                    content: `❌ Annonce trop longue (${pourquoi.length} caractères, maximum ${MAX_ANNONCE}).`
                });
            }

            // Récupérer tous les membres du serveur
            await guild.members.fetch();

            // Groupe de rôles défini dans config.js (RolesEntreprise)
            if (!Array.isArray(config.RolesEntreprise)) {
                console.error("[annonce] config.RolesEntreprise est introuvable dans config.js.");
                return await interaction.editReply({
                    content: "❌ La liste des rôles à notifier (RolesEntreprise) est absente de la config."
                });
            }

            // Garde uniquement les rôles présents sur le serveur
            const roleIds = config.RolesEntreprise.filter((id) => {
                if (!id || !guild.roles.cache.has(id)) {
                    console.warn(`[annonce] Rôle ${id} introuvable sur le serveur, ignoré.`);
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
                .setDescription(pourquoi)
                .setThumbnail(guild.iconURL())
                .setFooter({ text: guild.name, iconURL: guild.iconURL() });
                
            // Embed envoyé dans Annonce
            const AnnonceEmbed = new EmbedBuilder()
                .setColor("#d6c100")
                .setTitle(`Annonce`)
                .setDescription(pourquoi)
                .setThumbnail(guild.iconURL())
                .setFooter({ text: guild.name, iconURL: guild.iconURL() });

            // Embed envoyé dans les logs
            const logsEmbed = new EmbedBuilder()
                .setColor("#d6c100")
                .setTitle(guild.name)
                .setDescription(
                    `<@${interaction.user.id}> a passé une annonce !\n\n` +
                    `───────────────────────\n` +
                    `📖 **Annonce**\n${pourquoi}`
                );

            

            // ─── Salon des Annonces ─────────────────────────────────────────────────────
            const AnnonceChannel = client.channels.cache.get(config.DCC.Annonce);

            if (AnnonceChannel) {
                try {
                    const annonce = await AnnonceChannel.send({
                        content: `|| ${roleIds.map((id) => `<@&${id}>`).join(" ")} ||`,
                        embeds: [AnnonceEmbed]
                    });

                    // Réaction automatique : emoji "YellowCheck" (✅ si introuvable)
                    const emoji = client.emojis.cache.find((e) => e.name === "YellowCheck");
                    await annonce.react(emoji ?? "✅");
                } catch (err) {
                    console.error("⚠️ Impossible d'envoyer l'annonce ou d'ajouter la réaction :", err.message);
                }
            } else {
                console.log(`Salon Annonce avec l'ID ${config.DCC.Annonce} introuvable.`);
            }
            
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

            // Suppression de la confirmation après 5 secondes
            setTimeout(() => interaction.deleteReply().catch(() => {}), 5000);

        } catch (err) {
            if (err.code === 10062) {
                console.warn("[annonce] Interaction expirée ou déjà prise en charge (10062) : aucune annonce envoyée.");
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