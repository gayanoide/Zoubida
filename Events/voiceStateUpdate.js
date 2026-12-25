const Discord = require("discord.js")
const config = require("../config")
const { logOwner, embedLog } = require("../Utils/logger")

const P = Discord.PermissionFlagsBits

// Récupère la config des vocaux privés d'un serveur
function getConfig(client, guildId) {
    return new Promise((resolve, reject) => {
        client.db.query("SELECT * FROM privatevoc WHERE guildID = ?", [guildId], (err, req) => {
            if (err) return reject(err)
            resolve(req && req.length > 0 ? req[0] : null)
        })
    })
}

module.exports = async (client, oldState, newState) => {

    // Rien à faire si le membre n'a pas changé de salon (mute, caméra, partage d'écran...)
    if (oldState.channelId === newState.channelId) return

    const guild = newState.guild
    const membre = newState.member || oldState.member
    if (!membre) return

    let conf
    try {
        conf = await getConfig(client, guild.id)
    } catch (err) {
        return console.error("❌ Erreur SQL (privatevoc) :", err.message)
    }

    // Serveur sans vocaux privés configurés : on ignore
    if (!conf) return

    const { channelID, categoryID } = conf

    const infosServeur = `${guild.name}\n`
    const infosMembre = `<@${membre.id}> (${membre.user.username})`

    // ─── Salon "créer un vocal" ──────────────────────────────────────────────
    if (newState.channelId && newState.channelId === channelID) {
        const permissions = [
            {
                id: membre.id,
                allow: [P.Connect, P.Speak, P.ViewChannel],
            },
            {
                id: guild.roles.everyone.id,
                allow: [P.ViewChannel, P.Connect],
                deny: [P.UseSoundboard], // soundboard bloqué pour tout le monde
            },
        ]

        // Le rôle VIP n'existe que sur certains serveurs
        if (config.Roles?.vip && guild.roles.cache.has(config.Roles.vip)) {
            permissions.push({
                id: config.Roles.vip,
                allow: [P.UseSoundboard], // soundboard autorisé pour les VIP
            })
        }

        try {
            const vocal = await guild.channels.create({
                type: Discord.ChannelType.GuildVoice,
                name:  `🔊・${membre.displayName}`.slice(0, 100),
                parent: categoryID,
                permissionOverwrites: permissions,
            })

            // On enregistre le vocal AVANT le déplacement, pour qu'il soit supprimé s'il reste vide
            client.createdChannels.add(vocal.id)

            try {
                await newState.setChannel(vocal)
            } catch (err) {
                // Le membre a quitté entre-temps : on supprime le vocal inutile
                console.error("⚠️ Déplacement impossible :", err.message)
                client.createdChannels.delete(vocal.id)
                await vocal.delete().catch(() => {})
                return
            }

            await logOwner(client, embedLog("🔊 Vocal créé", "Green", [
                { name: "🏠 Serveur", value: infosServeur, inline: true },
                { name: "👤 Membre", value: infosMembre, inline: true },
                { name: "🎙️ Vocal", value: vocal.name, inline: true },
            ]))
        } catch (err) {
            console.error("❌ Erreur création vocal :", err.message)

            await logOwner(client, embedLog("⚠️ Vocal — échec de création", "Orange", [
                { name: "🏠 Serveur", value: infosServeur, inline: true },
                { name: "👤 Membre", value: infosMembre, inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]))
        }
    }

    // ─── Suppression de l'ancien vocal s'il est vide ─────────────────────────
    if (oldState.channelId && client.createdChannels.has(oldState.channelId)) {
        const ancien = guild.channels.cache.get(oldState.channelId)

        if (!ancien) {
            client.createdChannels.delete(oldState.channelId)
            return
        }

        if (ancien.members.size === 0) {
            client.createdChannels.delete(ancien.id)

            try {
                const nom = ancien.name
                await ancien.delete()

                await logOwner(client, embedLog("🗑️ Vocal supprimé", "Red", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "🎙️ Vocal", value: nom, inline: true },
                    { name: "👤 Dernier membre", value: infosMembre, inline: true },
                ]))
            } catch (err) {
                console.error("❌ Erreur suppression vocal :", err.message)

                await logOwner(client, embedLog("⚠️ Vocal — échec de suppression", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "🎙️ Vocal", value: ancien.name, inline: true },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]))
            }
        }
    }
}