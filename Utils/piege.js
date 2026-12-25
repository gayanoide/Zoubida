// Salons pièges stockés en base (table "piege"), avec un cache mémoire
const cache = new Map() // guildID → channelID
let chargement = null

function requete(client, sql, params = []) {
    return new Promise((resolve, reject) => {
        client.db.query(sql, params, (err, result) => (err ? reject(err) : resolve(result)))
    })
}

// Charge la table une seule fois
async function charger(client) {
    if (!chargement) {
        chargement = requete(client, "SELECT guildID, channelID FROM piege")
            .then(lignes => {
                cache.clear()
                for (const l of lignes) cache.set(l.guildID, l.channelID)
            })
            .catch(err => {
                chargement = null // nouvelle tentative au prochain message
                console.error("⚠️ Impossible de charger les salons pièges :", err.message)
            })
    }
    await chargement
}

// ID du salon piège d'un serveur (null si aucun)
async function getSalon(client, guildId) {
    await charger(client)
    return cache.get(guildId) ?? null
}

async function definir(client, guildId, channelId) {
    await requete(
        client,
        `INSERT INTO piege (guildID, channelID) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE channelID = VALUES(channelID)`,
        [guildId, channelId]
    )
    cache.set(guildId, channelId)
}

async function retirer(client, guildId) {
    await requete(client, "DELETE FROM piege WHERE guildID = ?", [guildId])
    cache.delete(guildId)
}

module.exports = { getSalon, definir, retirer }