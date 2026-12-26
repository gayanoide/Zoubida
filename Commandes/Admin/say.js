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
        {
            type: "string",
            name: "role",
            description: "Rôle à mentionner (au début, ou à la place de {role} dans le message)",
            required: false,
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
            console.error("⚠️ Erreur autocomplete /say :", err.message);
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

            const texteSaisi = interaction.options.getString("message").replace(/\\n/g, "\n").trim();
            const roleId = interaction.options.getString("role");
            const salon = interaction.channel;

            if (!texteSaisi) {
                return repondreEtEffacer(interaction, "❌ Le message est vide.");
            }

            // ─── Rôle à mentionner ───────────────────────────────────────────
            // L'autocomplétion ne fait que proposer : une valeur peut être tapée à la main,
            // donc on revérifie ici que le rôle existe et que la personne a le droit de l'utiliser.
            let role = null;
            if (roleId) {
                role = interaction.guild.roles.cache.get(roleId) ?? null;
                if (!role || !peutDonner(interaction, role)) {
                    return repondreEtEffacer(interaction, "❌ Rôle invalide, ou tu n'as pas le droit de l'utiliser. Choisis-le dans la liste proposée.");
                }
            }

            // {role} dans le message = emplacement de la mention ; sans {role}, elle est placée au début
            let texte = texteSaisi;
            if (role) {
                const mention = `<@&${role.id}>`;
                texte = texteSaisi.includes("{role}")
                    ? texteSaisi.replaceAll("{role}", mention)
                    : `${mention}\n${texteSaisi}`;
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
                    allowedMentions: {
                        parse: [],
                        roles: role ? [role.id] : []
                    }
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
                ...(role ? [{ name: "🔔 Rôle mentionné", value: `${role.name}\n\`${role.id}\``, inline: false }] : []),
                { name: "💬 Message", value: texte, inline: false },
            ]));

            // Un rôle non mentionnable n'est notifié que si le bot a "Mentionner @everyone, @here et tous les rôles"
            if (role && !role.mentionable && !permissionsBot.has(PermissionFlagsBits.MentionEveryone)) {
                return repondreEtEffacer(
                    interaction,
                    "✅ Message envoyé, mais ⚠️ ce rôle n'est pas mentionnable : il n'a pas été notifié (active « Autoriser tout le monde à mentionner ce rôle » ou donne-moi la permission « Mentionner @everyone, @here et tous les rôles »).",
                    10000
                );
            }

            await repondreEtEffacer(interaction, "✅ Message envoyé.");

        } catch (err) {
            console.error("Erreur inattendue /say :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur inattendue est survenue.");
        }
    }
};