const chalk = require("chalk")
const fs = require("fs")
const path = require("path")

const DOSSIER = path.join(__dirname, "..", "Commandes")

// Charge tous les .js d'un dossier, puis descend dans les sous-dossiers
function chargerDossier(client, dossier, categorie, stats) {
    for (const entree of fs.readdirSync(dossier, { withFileTypes: true })) {
        const chemin = path.join(dossier, entree.name)

        // Sous-dossier : son nom devient la catégorie
        if (entree.isDirectory()) {
            chargerDossier(client, chemin, entree.name, stats)
            continue
        }

        if (!entree.name.endsWith(".js")) continue

        try {
            const command = require(chemin)

            if (!command || !command.name) {
                console.log(chalk.yellow(`⚠️  Ignoré (pas de "name") : ${entree.name}`))
                stats.ignorees++
                continue
            }

            // Le dossier prime sur le champ "category" du fichier
            if (categorie) command.category = categorie
            else command.category = command.category || "Sans catégorie"

            client.commands.set(command.name, command)

            if (Array.isArray(command.aliases)) {
                command.aliases.forEach(alias => client.aliases.set(alias, command.name))
            }

            stats.chargees++
        } catch (err) {
            console.error(chalk.red(`❌ Erreur de chargement de ${entree.name} :`), err.message)
            stats.erreurs++
        }
    }
}

module.exports = client => {
    if (!fs.existsSync(DOSSIER)) {
        return console.log(chalk.red(`❌ Dossier introuvable : ${DOSSIER}`))
    }

    const stats = { chargees: 0, ignorees: 0, erreurs: 0 }
    chargerDossier(client, DOSSIER, null, stats)

    if (stats.chargees === 0) {
        console.log(chalk.red("Commandes - 0 commande chargée"))
    }
}