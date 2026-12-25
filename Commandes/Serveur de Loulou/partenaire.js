const Discord = require("discord.js");
const { EmbedBuilder } = require("discord.js");
const config = require("../../config");

module.exports = {
    name: "partenaire",
    description: `Donne les role Partenaire`,
    dm: false,
    category: "Recrutement",
    options: [
        {
            type: "mentionable",
            name: "qui",
            description: "Qui ?",
            required: true,
            autocomplete: false
        },
    ],

    async run(Client, interaction) {
        try {
            const roleId = config.Roles.Partenaire;
            const roleId2 = config.Roles.EntsExt;
            const logs = config.Logs; // ID du salon pour les logs
            const member = interaction.options.getMentionable("qui");

            if (member && roleId && roleId2 && member.user) {
                await member.roles.add(roleId);
                await member.roles.add(roleId2);

                // Embed de confirmation pour l'utilisateur mentionné
                const confirmationEmbed = new EmbedBuilder()
                    .setTitle(interaction.guild.name)
                    .setDescription(`${member} a recu ses roles !`);
                
                // Embed à envoyer les logs
                const embedlogs = new EmbedBuilder()
                    .setTitle(interaction.guild.name)
                    .setDescription(`${member} est passé <@&${roleId}> par <@${interaction.user.id}> !`);

                // Répond à l'utilisateur dans l'interaction
                await interaction.reply({ embeds: [confirmationEmbed] });

                // Récupère le message et le supprime après 5 secondes
                const replyMsg = await interaction.fetchReply();
                setTimeout(() => {
                    replyMsg.delete().catch(() => {});
                }, 5000);

                // logs
                const channel2 = Client.channels.cache.get(logs)
                if (channel2) {
                    await channel2.send({ embeds : [embedlogs] });
                } else {
                    console.log(`Salon avec l'ID ${logs} introuvable.`);
                }
            } else {
                await interaction.reply({
                    content: "Impossible d'attribuer le rôle. Vérifiez les paramètres.",
                    ephemeral: true
                });
            }
        } catch (err) {
            console.log(err);
            await interaction.reply({
                content: "Une erreur est survenue lors de l'exécution de la commande.",
                ephemeral: true
            });
        }
    }
};
