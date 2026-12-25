const Discord = require("discord.js")
const config = require("../config")
const { logOwner, embedLog } = require("../Utils/logger")

module.exports = async (client, member) => {

    const guild = member.guild
    const salonGeneral = guild.channels.cache.get(config.General)

    // ─── Log en MP au propriétaire (sauf serveur DCC) ────────────────────────
    if (guild.id !== config.Server.DCC) {
        await logOwner(client, embedLog("📥 Nouveau membre", "Green", [
            { name: "🏠 Serveur", value: `${guild.name}\n\`${guild.id}\``, inline: false },
            { name: "👤 Membre", value: `<@${member.id}> (${member.user.username})\n\`${member.id}\``, inline: false },
            { name: "👥 Membres", value: `${guild.memberCount}`, inline: true },
            { name: "📅 Compte créé", value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:D>`, inline: true },
        ]).setThumbnail(member.user.displayAvatarURL({ size: 128 })))
    }

    // Messages publics : uniquement sur le serveur qui contient le salon général configuré
    if (!salonGeneral) return

    const embedArrivee = new Discord.EmbedBuilder()
        .setTitle("Arrivant")
        .setDescription(
            `Bienvenue à toi <@${member.id}> !\n\n` +
            `Grâce à toi, nous sommes désormais ${guild.memberCount} membres !`
        )
        .setTimestamp()
        .setColor("Green")
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))

    // ─── Message privé au nouveau membre (peut échouer si ses MP sont fermés) ─
    try {
        await member.send({ embeds: [embedArrivee] })
    } catch (err) {
        if (err.code === 50007) {
            console.log(`MP désactivés pour ${member.user.username}, envoi dans le général uniquement.`)
        } else {
            console.error("⚠️ Erreur MP d'arrivée :", err.message)
        }
    }

    // ─── Salon général ───────────────────────────────────────────────────────
    try {
        await salonGeneral.send({ embeds: [embedArrivee] })
    } catch (err) {
        console.error("⚠️ Impossible d'envoyer l'arrivée dans le général :", err.message)
    }
}