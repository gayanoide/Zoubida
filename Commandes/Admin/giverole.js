const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");
const { logOwner, embedLog } = require("../../Utils/logger");

// Compare deux ID en texte (évite les soucis si Owner_ID est écrit sans guillemets)
function estProprietaireBot(userId) {
    return String(userId) === String(config.Owner_ID);
}

// Peut utiliser /giverole : propriétaire du bot, ou permission "Voir les logs du serveur"
function estAutorise(interaction) {
    return estProprietaireBot(interaction.user.id)
        || (interaction.memberPermissions?.has(PermissionFlagsBits.ViewAuditLog) ?? false);
}

// Cette personne peut-elle donner ce rôle ? (utilisé par l'autocomplétion et la commande)
function peutDonner(interaction, role) {
    const guild = interaction.guild;

    if (role.id === guild.id) return false;   // @everyone
    if (role.managed) return false;           // rôle de bot / intégration
    if (!role.editable) return false;         // au-dessus du rôle du bot

    // Propriétaire du serveur et du bot : pas de limite de hiérarchie
    if (interaction.user.id === guild.ownerId || estProprietaireBot(interaction.user.id)) return true;

    // Le rôle doit être strictement sous le rôle le plus haut du modérateur
    return interaction.member.roles.highest.comparePositionTo(role) > 0;
}

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content, allowedMentions: { parse: [] } }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "giverole",
    description: "Donne un rôle à un membre.",
    permission: PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Admin",
    options: [
        {
            type: "user",
            name: "qui",
            description: "Qui ?",
            required: true,
            autocomplete: false
        },
        {
            type: "string",
            name: "role",
            description: "Quel rôle ?",
            required: true,
            autocomplete: true
        },
    ],

    // ─── Autocomplétion : rôles que la personne peut donner ──────────────────
    async autocomplete(client, interaction) {
        let choix = [];

        try {
            const guild = interaction.guild;
            if (!guild || !interaction.member || !estAutorise(interaction)) {
                return await interaction.respond([]);
            }

            const recherche = interaction.options.getFocused().toLowerCase().trim();

            choix = guild.roles.cache
                .filter(r => peutDonner(interaction, r) && r.name.toLowerCase().includes(recherche))
                .sort((a, b) => b.position - a.position)
                .first(25)
                .map(r => ({ name: r.name.slice(0, 100), value: r.id }));
        } catch (err) {
            console.error("⚠️ Erreur autocomplete /giverole :", err.message);
        }

        try {
            await interaction.respond(choix);
        } catch {
            // L'interaction a expiré : rien à faire
        }
    },

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild || !interaction.member) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            const infosServeur = `${interaction.guild.name}\n\`${interaction.guild.id}\``;

            // ─── Vérification des permissions ────────────────────────────────
            if (!estAutorise(interaction)) {
                await logOwner(client, embedLog("❌ /giverole — permission refusée", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.member.displayName})`, inline: true },
                ]));
                return repondreEtEffacer(interaction, "❌ Tu n'as pas la permission d'utiliser cette commande.");
            }

            const membre = interaction.options.getMember("qui");
            const roleId = interaction.options.getString("role").trim();
            const role = interaction.guild.roles.cache.get(roleId);

            if (!membre) {
                return repondreEtEffacer(interaction, "❌ Cette personne n'est pas sur le serveur.");
            }

            if (!role) {
                return repondreEtEffacer(interaction, "❌ Rôle introuvable : choisis un rôle dans la liste proposée.");
            }

            if (!peutDonner(interaction, role)) {
                return repondreEtEffacer(interaction, "❌ Tu ne peux pas donner ce rôle (rôle supérieur ou égal au tien, ou que je ne peux pas gérer).");
            }

            if (membre.roles.cache.has(role.id)) {
                return repondreEtEffacer(interaction, `❌ ${membre.displayName} a déjà le rôle **${role.name}**.`);
            }

            // ─── Attribution ─────────────────────────────────────────────────
            try {
                await membre.roles.add(role, `Rôle donné par ${interaction.member.displayName}`.slice(0, 500));
            } catch (err) {
                console.error("Erreur /giverole :", err);

                await logOwner(client, embedLog("⚠️ /giverole — échec", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "🛠️ Modérateur", value: `<@${interaction.user.id}>`, inline: true },
                    { name: "👤 Membre", value: `<@${membre.id}> (${membre.displayName})`, inline: false },
                    { name: "🏷️ Rôle", value: role.name, inline: true },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]));

                return repondreEtEffacer(interaction, "❌ Impossible de donner ce rôle (vérifie que j'ai la permission « Gérer les rôles »).");
            }

            // ─── Log en MP ───────────────────────────────────────────────────
            await logOwner(client, embedLog("🏷️ Rôle donné", "Green", [
                { name: "🏠 Serveur", value: infosServeur, inline: false },
                { name: "👤 Membre", value: `<@${membre.id}> (${membre.displayName})\n\`${membre.id}\``, inline: false },
                { name: "🏷️ Rôle", value: `${role.name}\n\`${role.id}\``, inline: true },
                { name: "🛠️ Modérateur", value: `<@${interaction.user.id}> (${interaction.member.displayName})`, inline: true },
            ]));

            await repondreEtEffacer(interaction, `✅ ${membre.displayName} a reçu le rôle **${role.name}**.`);

        } catch (err) {
            console.error("Erreur inattendue /giverole :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur inattendue est survenue.");
        }
    }
};