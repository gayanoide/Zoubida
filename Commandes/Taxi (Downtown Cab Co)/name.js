const { EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "name",
    description: "Envoie le message pour se renommer (Nom et Prénom RP).",
    permission: PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild || !interaction.channel) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            const embed = new EmbedBuilder()
                .setTitle("📝 Décline ton identité")
                .setDescription("Clique sur le bouton ci-dessous pour mettre ton Nom et Prénom RP.")
                .setColor(0x5865F2)
                .setFooter({ text: interaction.guild.name, iconURL: interaction.guild.iconURL() ?? undefined });

            const bouton = new ButtonBuilder()
                .setCustomId("open_rename_modal")
                .setLabel("Se renommer")
                .setStyle(ButtonStyle.Primary)
                .setEmoji("✏️");

            await interaction.channel.send({
                embeds: [embed],
                components: [new ActionRowBuilder().addComponents(bouton)],
            });

            await repondreEtEffacer(interaction, "✅ Message envoyé.");
        } catch (err) {
            console.error("Erreur /name :", err);
            await repondreEtEffacer(interaction, "❌ Impossible d'envoyer le message (vérifie mes permissions dans ce salon).");
        }
    }
};