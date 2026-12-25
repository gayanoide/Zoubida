const Discord = require("discord.js")
const config = require("../config")
const { logOwner, embedLog } = require("../Utils/logger")
const { getSalon } = require("../Utils/piege")

const RAISON = "Hack"
const SUPPRESSION_SECONDES = 60 * 60 // messages de la dernière heure

// Évite de traiter deux fois la même personne si elle écrit plusieurs messages d'affilée
const enCours = new Set()

// DCC : log dans le salon de logs du serveur. Autres serveurs : log en MP.
async function envoyerLog(client, guild, embed) {
    if (guild.id === config.Server.DCC) {
        const salon = guild.channels.cache.get(config.DCC.Logs)
        if (salon) await salon.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {})
        return
    }
    await logOwner(client, embed)
}

// Ajoute les réactions configurées à un message
async function reagir(client, message) {
    for (const [nom, salons] of Object.entries(config.Reactions ?? {})) {
        if (config.Server?.[nom] !== message.guild.id) continue

        const emojis = salons[message.channelId]
        if (!emojis) return

        for (const e of emojis) {
            let emoji = e

            // Emoji personnalisé : ":Nom:"
            if (/^:.+:$/.test(e)) {
                const nomEmoji = e.slice(1, -1)
                emoji = client.emojis.cache.find(x => x.name === nomEmoji)
                if (!emoji) continue
            }

            try {
                await message.react(emoji)
            } catch (err) {
                console.error(`⚠️ Réaction impossible (${e}) :`, err.message)
                return
            }
        }
        return
    }
}

module.exports = async (client, message) => {

    // Ignore les MP, les bots et les webhooks
    if (!message.guild || message.author.bot || message.webhookId) return

    // ─── Réactions automatiques ──────────────────────────────────────────────
    await reagir(client, message)

    // Uniquement dans le salon piège défini en base
    const salonId = await getSalon(client, message.guild.id)
    if (!salonId || message.channelId !== salonId) return

    const guild = message.guild
    const user = message.author

    // Déjà en cours de traitement : on supprime juste le message
    if (enCours.has(user.id)) {
        message.delete().catch(() => {})
        return
    }
    enCours.add(user.id)
    setTimeout(() => enCours.delete(user.id), 15000)

    try {
        const membre = message.member ?? await guild.members.fetch(user.id).catch(() => null)
        if (!membre) return

        // Protège l'équipe : jamais de sanction sur le staff ni sur le propriétaire du bot
        const estStaff =
            String(user.id) === String(config.Owner_ID) ||
            user.id === guild.ownerId ||
            membre.permissions.has(Discord.PermissionFlagsBits.Administrator) ||
            membre.permissions.has(Discord.PermissionFlagsBits.ManageMessages) ||
            membre.permissions.has(Discord.PermissionFlagsBits.ViewAuditLog)

        if (estStaff) return

        const infosServeur = `${guild.name}\n\`${guild.id}\``
        const contenu = (message.content || "(pas de texte : image, lien ou autre)").slice(0, 500)

        // ─── 1. Supprime le message déclencheur ──────────────────────────────
        await message.delete().catch(() => {})

        // ─── 2. Prévient la personne (peut échouer si ses MP sont fermés) ────
        try {
            await membre.send({
                embeds: [
                    new Discord.EmbedBuilder()
                        .setColor("Red")
                        .setTitle("⚠️ Compte probablement piraté")
                        .setDescription(
                            `Tu as été expulsé de **${guild.name}** car tu as écrit dans un salon interdit, ` +
                            `ce que font les comptes piratés.\n\n` +
                            `Si ton compte est compromis : change ton mot de passe, active la double authentification ` +
                            `et déconnecte les appareils inconnus. Tu pourras ensuite rejoindre à nouveau le serveur.`
                        ),
                ],
            })
        } catch { /* MP fermés */ }

        // ─── 3. Expulsion + suppression des messages de la dernière heure ────
        // Un kick simple ne supprime aucun message. On bannit donc avec suppression
        // de l'historique, puis on débannit aussitôt : c'est une expulsion, la personne peut revenir.
        let methode = ""
        let reussi = false
        let erreurTexte = ""

        if (membre.bannable) {
            try {
                await guild.members.ban(user.id, {
                    reason: `${RAISON} (salon piège)`,
                    deleteMessageSeconds: SUPPRESSION_SECONDES,
                })
                methode = "Expulsion + messages de la dernière heure supprimés"
                reussi = true

                try {
                    await guild.members.unban(user.id, "Expulsion salon piège (débannissement automatique)")
                } catch (err) {
                    // Cas grave : la personne reste bannie
                    methode = "⚠️ Banni et NON débanni (échec du déban automatique)"
                    erreurTexte = err.message
                    console.error("⚠️ Échec du déban automatique :", err.message)
                }
            } catch (err) {
                erreurTexte = err.message
                console.error("⚠️ Échec du ban (salon piège) :", err.message)
            }
        }

        // Repli : simple expulsion (sans suppression des messages de la dernière heure)
        if (!reussi && membre.kickable) {
            try {
                await membre.kick(RAISON)
                methode = "Expulsion simple (suppression de l'historique impossible)"
                reussi = true
            } catch (err) {
                erreurTexte = err.message
                console.error("⚠️ Échec du kick (salon piège) :", err.message)
            }
        }

        if (!reussi) methode = "❌ Aucune sanction possible (rôle du bot trop bas ou permissions manquantes)"

        // ─── 4. Log ──────────────────────────────────────────────────────────
        const champs = [
            { name: "🏠 Serveur", value: infosServeur, inline: false },
            { name: "👤 Membre", value: `<@${user.id}> (${membre.displayName} / @${user.username})\n\`${user.id}\``, inline: false },
            { name: "📍 Salon piège", value: `<#${salonId}>`, inline: true },
            { name: "🔨 Action", value: methode, inline: false },
            { name: "💬 Message", value: contenu, inline: false },
        ]
        if (erreurTexte) champs.push({ name: "❗ Erreur", value: erreurTexte, inline: false })

        await envoyerLog(
            client,
            guild,
            embedLog("🪤 Salon piège déclenché", reussi ? "Red" : "Orange", champs)
                .setThumbnail(user.displayAvatarURL({ size: 128 }))
        )

    } catch (err) {
        console.error("Erreur salon piège :", err)
    }
}