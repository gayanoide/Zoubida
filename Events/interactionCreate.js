const { TextInputBuilder, ModalBuilder, ActionRowBuilder, TextInputStyle, MessageFlags } = require("discord.js");
const { gererTicket } = require("../Fonctions/ticket");

// Retrouve une commande par son nom ou par un de ses alias (ex : /cmd → commande)
function trouverCommande(client, nom) {
    return client.commands.get(nom) ?? client.commands.get(client.aliases.get(nom));
}

module.exports = async (client, interaction) => {

    // ==================== TICKETS (boutons et fenêtres, valables même après un redémarrage) ====================
    if ((interaction.isButton() || interaction.isModalSubmit()) && await gererTicket(client, interaction)) return;

    // ==================== AUTOCOMPLÉTION ====================
    if (interaction.isAutocomplete()) {
        const command = trouverCommande(client, interaction.commandName);

        try {
            if (command?.autocomplete) {
                await command.autocomplete(client, interaction);
                return;
            }

            // Autocomplétion de la commande "help"
            if (interaction.commandName === "help") {
                const saisie = interaction.options.getFocused();
                const choix = client.commands
                    .filter(cmd => saisie === "" || cmd.name.includes(saisie))
                    .first(25)
                    .map(cmd => ({ name: cmd.name, value: cmd.name }));
                await interaction.respond(choix);
            }
        } catch (err) {
            console.error("Erreur autocomplete :", err.message);
        }
        return;
    }

    // ==================== COMMANDES SLASH ====================
    if (interaction.isChatInputCommand()) {
        const command = trouverCommande(client, interaction.commandName);
        if (!command) return;

        try {
            await command.run(client, interaction, interaction.options, client.db);
        } catch (err) {
            console.error("Erreur commande :", err);

            const message = { content: "Une erreur est survenue lors de l'exécution de la commande.", flags: MessageFlags.Ephemeral };
            if (interaction.replied || interaction.deferred) {
                await interaction.followUp(message).catch(() => {});
            } else {
                await interaction.reply(message).catch(() => {});
            }
        }
        return;
    }

    // ==================== BOUTONS ====================
    if (interaction.isButton()) {

        // Ouvre le modal de renommage
        if (interaction.customId === "open_rename_modal") {
            const modal = new ModalBuilder()
                .setCustomId("rename_modal")
                .setTitle("Changer votre pseudo");

            const nicknameInput = new TextInputBuilder()
                .setCustomId("new_nickname")
                .setLabel("Nouveau pseudo")
                .setStyle(TextInputStyle.Short)
                .setMinLength(2)
                .setMaxLength(32)
                .setPlaceholder("Entrez votre Nom et Prénom RP...")
                .setRequired(true);

            modal.addComponents(new ActionRowBuilder().addComponents(nicknameInput));
            return await interaction.showModal(modal);
        }

        return;
    }

    // ==================== MODALS ====================
    if (interaction.isModalSubmit()) {

        if (interaction.customId === "rename_modal") {
            const newNickname = interaction.fields.getTextInputValue("new_nickname").trim();

            await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

            try {
                await interaction.member.setNickname(newNickname);
                await interaction.editReply({ content: `Ton pseudo a été changé en **${newNickname}** !` });
            } catch (error) {
                console.error("Erreur renommage :", error.message);
                await interaction.editReply({ content: "Je n'ai pas la permission de changer ton pseudo." }).catch(() => {});
            }

            // Supprime la réponse après 5 secondes
            setTimeout(() => interaction.deleteReply().catch(() => {}), 5000);
        }
    }
};