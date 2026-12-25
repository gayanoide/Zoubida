const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");
const { logOwner, embedLog } = require("../../Utils/logger");

// Compare deux ID en texte (évite les soucis si Owner_ID est écrit sans guillemets)
function estProprietaireBot(userId) {
    return String(userId) === String(config.Owner_ID);
}

// Peut utiliser /say : propriétaire du bot, ou permission "Voir les logs du serveur"
function estAutorise(interaction) {
    return estProprietaireBot(interaction.user.id)
        || (interaction.memberPermissions?.has(PermissionFlagsBits.ViewAuditLog) ?? false);
}

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "say",
    description: "Fait parler le bot dans ce salon.",
    permission: PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Admin",
    options: [
        {
            type: "string",
            name: "message",
            description: "Message à envoyer (\\n pour un retour à la ligne)",
            required: true,
            autocomplete: false
        },
    ],

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild || !interaction.channel) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            // ─── Vérification des permissions ────────────────────────────────
            if (!estAutorise(interaction)) {
                await logOwner(client, embedLog("❌ /say — permission refusée", "Orange", [
                    { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                ]));
                return repondreEtEffacer(interaction, "❌ Tu n'as pas la permission d'utiliser cette commande.");
            }

            const texte = interaction.options.getString("message").replace(/\\n/g, "\n").trim();
            const salon = interaction.channel;

            if (!texte) {
                return repondreEtEffacer(interaction, "❌ Le message est vide.");
            }

            if (texte.length > 2000) {
                return repondreEtEffacer(interaction, "❌ Le message dépasse 2000 caractères (limite de Discord).");
            }

            // ─── Le bot peut-il écrire dans ce salon ? ───────────────────────
            const permissionsBot = salon.permissionsFor(interaction.guild.members.me);
            if (!permissionsBot?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
                return repondreEtEffacer(interaction, "❌ Je n'ai pas la permission d'écrire dans ce salon.");
            }

            // ─── Envoi (sans aucun ping) ─────────────────────────────────────
            try {
                await salon.send({
                    content: texte,
                    allowedMentions: { parse: [] }
                });
            } catch (err) {
                console.error("Erreur /say :", err);

                await logOwner(client, embedLog("⚠️ /say — échec", "Orange", [
                    { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                    { name: "📍 Salon", value: `<#${salon.id}>`, inline: true },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]));

                return repondreEtEffacer(interaction, "❌ Impossible d'envoyer le message.");
            }

            // ─── Log en MP ───────────────────────────────────────────────────
            await logOwner(client, embedLog("🗣️ /say utilisé", "Blue", [
                { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                { name: "📍 Salon", value: `<#${salon.id}>`, inline: true },
                { name: "👤 Lancé par", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
                { name: "💬 Message", value: texte, inline: false },
            ]));

            await repondreEtEffacer(interaction, "✅ Message envoyé.");

        } catch (err) {
            console.error("Erreur inattendue /say :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur inattendue est survenue.");
        }
    }
};