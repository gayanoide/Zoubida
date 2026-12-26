const Discord = require("discord.js")
const loadSlashCommands = require("../Loaders/loadSlashCommands")
const demarrerPrimeScheduler = require("../Fonctions/primeScheduler")
const demarrerTwitch = require("../Fonctions/twitchScheduler")
const { synchroniserTickets } = require("../Fonctions/ticket")
const { logOwner } = require("../Utils/logger")

// ─── Couleurs console ─────────────────────────────────────────────────────────
const JAUNE = "\x1B[33m"
const VERT = "\x1B[32m"
const BLEU = "\x1B[34m"
const ROUGE = "\x1B[31m"
const RESET = "\x1B[0m"

// ─── Utilitaires d'affichage ──────────────────────────────────────────────────
const ANSI = /\x1B\[[0-9;]*m/g

// Largeur réelle d'un texte dans la console (les emojis prennent 2 colonnes)
function largeurAffichee(texte) {
    let largeur = 0
    for (const car of texte.replace(ANSI, "")) {
        const cp = car.codePointAt(0)

        // Caractères invisibles (sélecteurs de variation, ZWJ, accents combinants)
        if (cp === 0xFE0F || cp === 0x200D || (cp >= 0x0300 && cp <= 0x036F)) continue

        // Emojis larges
        if (
            (cp >= 0x1F300 && cp <= 0x1FAFF) ||
            cp === 0x2705 || cp === 0x274C || cp === 0x2728
        ) {
            largeur += 2
        } else {
            largeur += 1
        }
    }
    return largeur
}

function box(lines) {
    const interieur = Math.max(...lines.map(largeurAffichee)) + 4
    const bordure = "═".repeat(interieur)

    console.log("╔" + bordure + "╗")

    lines.forEach(line => {
        const espaces = interieur - largeurAffichee(line)
        const gauche = Math.floor(espaces / 2)
        const droite = espaces - gauche
        console.log("║" + " ".repeat(gauche) + line + " ".repeat(droite) + "║")
    })

    console.log("╚" + bordure + "╝")
}

// Construit la liste de tous les serveurs pour l'embed (coupée si trop longue)
function listeServeurs(client) {
    const MAX = 3500
    const serveurs = [...client.guilds.cache.values()]
        .sort((a, b) => b.memberCount - a.memberCount)

    let texte = ""
    let affiches = 0

    for (const guild of serveurs) {
        const ligne = `• **${guild.name}** — *${guild.memberCount}* membres\n`
        if ((texte + ligne).length > MAX) break
        texte += ligne
        affiches++
    }

    const restants = serveurs.length - affiches
    if (restants > 0) texte += `\n… et ${restants} autre(s) serveur(s)`

    return texte.trim()
}

// Restaure les boutons de rôles de chaque commande
// Retourne la liste des résultats : [{ serveur, ok, erreur }]
async function restaurerCollectors(client, commandes) {
    const resultats = []

    for (const nom of commandes) {
        const liste = await client.commands.get(nom)?.restoreCollector?.(client)
        if (Array.isArray(liste)) resultats.push(...liste)
    }

    return resultats
}

module.exports = async (client) => {

    // ─── Vérification des guilds en base de données ───────────────────────────
    client.guilds.cache.forEach(guild => {
        client.db.query(`SELECT * FROM server WHERE guild = ?`, [guild.id], (err, req) => {
            if (err) return console.error('Erreur SELECT:', err)

            if (req.length < 1) {
                client.db.query(`INSERT INTO server (guild) VALUES (?)`, [guild.id], (err2) => {
                    if (err2) console.error('Erreur INSERT:', err2)
                    else console.log(`✅ Guild ${guild.name} ajoutée en base.`)
                })
            }
        })
    })

    // ─── Nettoyage des vocaux vides au démarrage ──────────────────────────────
    client.guilds.cache.forEach(guild => {
        client.db.query(`SELECT * FROM privatevoc WHERE guildID = ?`, [guild.id], async (err, req) => {
            if (err || !req || req.length < 1) return

            const channelID = req[0].channelID
            const categoryID = req[0].categoryID

            const vocaux = guild.channels.cache.filter(c =>
                c.parentId === categoryID &&
                c.type === 2 &&
                c.id !== channelID
            )

            vocaux.forEach(async vocal => {
                if (vocal.members.size === 0) {
                    await vocal.delete()
                    console.log(`🗑️  ${JAUNE}Vocal vide supprimé : ${RESET}${vocal.name}`)
                } else {
                    client.createdChannels.add(vocal.id)
                    console.log(`♻️  ${JAUNE}Vocal récupéré : ${RESET}${vocal.name}`)
                }
            })
        })
    })

    // ─── Chargement des slash commandes ───────────────────────────────────────
    await loadSlashCommands(client)
    demarrerPrimeScheduler(client)
    demarrerTwitch(client)

    // ─── Tickets : met à jour les messages avec le texte de config.js et nettoie les salons orphelins
    synchroniserTickets(client).catch(err => console.error("[tickets] Synchronisation impossible :", err.message))

    // ─── Restauration des boutons de rôles ────────────────────────────────────
    const collectors = await restaurerCollectors(client, ["role", "setrole", "setroleloulou", "setroleloulou2"])

    // ─── Affichage propre ─────────────────────────────────────────────────────
    // Serveurs : toute la ligne en jaune
    const lignesServeurs = [...client.guilds.cache.values()].map(guild =>
        `${JAUNE}${guild.name} ${RESET} — ${guild.memberCount} membres`
    )

    // Collectors restaurés : une ligne par serveur
    const lignesCollectors = collectors.map(c =>
        c.ok
            ? `${JAUNE}${c.serveur}${RESET}`
            : `${ROUGE}❌ Collector échoué${RESET} — ${JAUNE}${c.serveur}${RESET}`
    )

    const lignes = [
        `${VERT}✅ Connecté en tant que ${client.user.tag}${RESET}`,
        `${BLEU}🌍 ${client.guilds.cache.size} serveur(s) Discord${RESET}`,
        "",
        ...lignesServeurs,
        "",
        `${VERT}✅ ${client.commands.size} commande(s) chargée(s)${RESET}`,
        `${VERT}✅ Base de données connectée${RESET}`,
        "",
    ]

    if (lignesCollectors.length > 0) {
        lignes.push(`${RESET} Collector de roles${RESET}`, ...lignesCollectors)
    }

    box(lignes)

    // ─── Log de démarrage en MP (tous les LoggerID) ──────────────────────────
    const texteCollectors = collectors.length === 0
        ? "Aucun message à restaurer."
        : collectors
            .map(c => c.ok ? `✅ ${c.serveur}` : `❌ ${c.serveur} : ${c.erreur}`)
            .join("\n")
            .slice(0, 1024)

    const startupEmbed = new Discord.EmbedBuilder()
        .setTitle("✅ Le bot vient de démarrer avec succès")
        .setDescription(
            `Connecté sur **${client.guilds.cache.size}** serveur(s) Discord :\n\n` +
            listeServeurs(client)
        )
        .addFields({ name: "🎭 Boutons de rôles restaurés", value: texteCollectors, inline: false })
        .setColor("Green")
        .setTimestamp()

    await logOwner(client, startupEmbed)
}