const { EmbedBuilder } = require("discord.js")
const config = require("../config")

// Liste des destinataires des logs (config.LoggerID), sans doublons
// Si LoggerID n'existe pas, on retombe sur Owner_ID
function destinataires() {
    const ids = config.LoggerID
        ? Object.values(config.LoggerID)
        : [config.Owner_ID]

    return [...new Set(ids.filter(Boolean).map(String))]
}

// Envoie un log en MP à toutes les personnes de config.LoggerID (ne plante jamais)
// "contenu" peut être un texte ou un embed
async function logOwner(client, contenu) {
    const message = typeof contenu === "string"
        ? { content: contenu.slice(0, 2000) }
        : { embeds: [contenu] }

    await Promise.allSettled(destinataires().map(async (id) => {
        try {
            const user = await client.users.fetch(id)
            await user.send(message)
        } catch (err) {
            console.error(`⚠️ Impossible d'envoyer le log en MP à ${id} :`, err.message)
        }
    }))
}

// Crée un embed de log standard
function embedLog(titre, couleur, champs = []) {
    return new EmbedBuilder()
        .setTitle(titre)
        .setColor(couleur)
        .addFields(champs.map(c => ({
            name: String(c.name).slice(0, 256),
            value: String(c.value).slice(0, 1024) || "—",
            inline: c.inline ?? false
        })))
        .setTimestamp()
}

module.exports = { logOwner, embedLog }