const Discord = require("discord.js")

// Envoie un embed avec un bouton de lien en réponse à une slash command
async function repondreLien(interaction, { titre, description, image, bouton }) {
    const embed = new Discord.EmbedBuilder()
        .setColor(0xF1C40F)
        .setTitle(titre)
        .setDescription(`👉 ${description}`)
        .setImage(image)

    const message = {
        embeds: [embed],
        allowedMentions: { parse: [] },
    }

    if (bouton) {
        message.components = [
            new Discord.ActionRowBuilder().addComponents(
                new Discord.ButtonBuilder()
                    .setStyle(Discord.ButtonStyle.Link)
                    .setLabel(bouton.label)
                    .setURL(bouton.url)
            ),
        ]
    }

    await interaction.reply(message)
}

module.exports = { repondreLien }