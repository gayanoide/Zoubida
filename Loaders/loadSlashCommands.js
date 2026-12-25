const Discord = require("discord.js")
const { REST } = require("@discordjs/rest")
const { Routes } = require("discord.js")

// Construit une slash command à partir d'une commande du bot
function construire(command, nom) {
    const slashcommand = new Discord.SlashCommandBuilder()
        .setName(nom)
        .setDescription(command.description)
        .setDMPermission(command.dm)
        .setDefaultMemberPermissions(command.permission === "Aucune" ? null : command.permission)

    if (command.options?.length >= 1) {
        for (const option of command.options) {
            const methode = `add${option.type.charAt(0).toUpperCase() + option.type.slice(1)}Option`

            slashcommand[methode](opt => {
                opt.setName(option.name)
                   .setDescription(option.description)
                   .setRequired(option.required)

                if (option.type === "string") opt.setAutocomplete(option.autocomplete)

                return opt
            })
        }
    }

    return slashcommand
}

module.exports = async client => {

    const commands = []

    for (const command of client.commands.values()) {
        commands.push(construire(command, command.name))

        // Chaque alias devient une slash command à part entière
        if (Array.isArray(command.aliases)) {
            for (const alias of command.aliases) {
                commands.push(construire(command, alias))
            }
        }
    }

    // Sécurité : on n'écrase pas les slash commandes existantes avec une liste vide
    if (commands.length === 0) {
        return console.log("⚠️  Aucune commande à enregistrer, slash commandes inchangées.")
    }

    const rest = new REST({ version: "10" }).setToken(client.token)

    await rest.put(Routes.applicationCommands(client.user.id), { body: commands })
    //console.log("Slash commandes bien chargées")
}