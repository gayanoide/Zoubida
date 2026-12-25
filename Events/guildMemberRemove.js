const Discord = require("discord.js")
const config = require("../config")
const { logOwner, embedLog } = require("../Utils/logger")

// Liste des rôles du membre (sans @everyone), limitée à 1024 caractères
function listerRoles(member) {
    return member.roles.cache
        .filter(r => r.id !== member.guild.id)
        .map(r => r.name)
        .join(", ")
        .slice(0, 1024) || "Aucun"
}

// ─── Notifications DCC (salon Aéroport + salon Patron) ───────────────────────
async function notifierDepartDCC(member) {
    const guild = member.guild

    // Uniquement sur le serveur DCC
    if (guild.id !== config.Server.DCC) return

    const roles = listerRoles(member)

    // ─── Salon Aéroport : départ d'un citoyen ────────────────────────────────
    const salonAeroport = guild.channels.cache.get(config.DCC.Aeroport)

    if (!salonAeroport) {
        console.log("Le salon config.DCC.Aeroport est introuvable.")
    } else {
        const embedCitoyen = new Discord.EmbedBuilder()
            .setTitle("Départ d'un Citoyen")
            .setColor("Red")
            .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
            .addFields(
                { name: "👤 Membre", value: `${member.user.username} (<@${member.id}>)`, inline: true },
                { name: "🆔 ID", value: member.id, inline: true },
                { name: "📅 Date", value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: false },
                { name: "🎭 Rôles", value: roles, inline: false }
            )
            .setFooter({ text: "Départ automatiquement détecté" })

        try {
            await salonAeroport.send({ embeds: [embedCitoyen] })
        } catch (err) {
            console.error("⚠️ Impossible d'envoyer le départ dans le salon Aéroport :", err.message)
        }
    }

    // ─── Salon Patron : départ d'un membre de l'entreprise ───────────────────
    const aUnRoleEntreprise = config.RolesEntreprise.some(roleId => member.roles.cache.has(roleId))
    if (!aUnRoleEntreprise) return

    const salonPatron = guild.channels.cache.get(config.DCC.Patron)
    if (!salonPatron) return

    const embedTaxi = new Discord.EmbedBuilder()
        .setTitle("🚨 Départ d'un membre TAXI")
        .setColor("#FF0000")
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
        .addFields(
            { name: "👤 Membre", value: `${member.user.username} (<@${member.id}>)`, inline: true },
            { name: "🆔 ID", value: member.id, inline: true },
            { name: "📅 Date", value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: false },
            { name: "🎭 Rôles", value: roles, inline: false }
        )
        .setFooter({ text: "Départ automatiquement détecté" })

    try {
        await salonPatron.send({ embeds: [embedTaxi] })
        console.log(`🚨 ${member.user.username} a quitté (${guild.name})`)
    } catch (err) {
        console.error("⚠️ Impossible d'envoyer la notification Patron :", err.message)
    }
}

module.exports = async (client, member) => {

    const guild = member.guild

    // ─── Log en MP au propriétaire (sauf serveur DCC) ────────────────────────
    if (guild.id !== config.Server.DCC) {
        const champs = [
            { name: "🏠 Serveur", value: `${guild.name}\n\`${guild.id}\``, inline: false },
            { name: "👤 Membre", value: `<@${member.id}> (${member.user.username})\n\`${member.id}\``, inline: false },
            { name: "👥 Membres restants", value: `${guild.memberCount}`, inline: true },
        ]

        if (member.joinedTimestamp) {
            champs.push({ name: "📅 Arrivé le", value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:D>`, inline: true })
        }

        await logOwner(client, embedLog("📤 Départ d'un membre", "Red", champs)
            .setThumbnail(member.user.displayAvatarURL({ size: 128 })))
    }

    // ─── Notifications DCC ───────────────────────────────────────────────────
    await notifierDepartDCC(member)

    // ─── Message public : uniquement sur le serveur du salon général ─────────
    const salonGeneral = guild.channels.cache.get(config.General)
    if (!salonGeneral) return

    const embedDepart = new Discord.EmbedBuilder()
        .setTitle("Départ")
        .setDescription(`Au revoir <@${member.id}> !\nNous sommes maintenant ${guild.memberCount} membres.`)
        .setTimestamp()
        .setColor("Red")
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))

    try {
        await salonGeneral.send({ embeds: [embedDepart] })
    } catch (err) {
        console.error("⚠️ Impossible d'envoyer le départ dans le général :", err.message)
    }
}