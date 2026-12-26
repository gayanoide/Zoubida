const { ChannelType, PermissionFlagsBits, MessageFlags } = require("discord.js");
const { logOwner, embedLog } = require("../../Utils/logger");
const { publierPanneau, getConfig, requete } = require("../../Fonctions/ticket");

// ─── Répond puis supprime le message après quelques secondes ─────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content, allowedMentions: { parse: [] } }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// Noms des permissions manquantes pour le bot dans un salon / une catégorie
function permissionsManquantes(salon, membreBot, liste) {
    const droits = salon.permissionsFor(membreBot);
    return liste.filter(([flag]) => !droits?.has(flag)).map(([, nom]) => nom);
}

module.exports = {
    name: "setticket",
    description: "Configurer les tickets (catégorie, rôles staff, message d'ouverture, logs).",
    dm: false,
    category: "Configuration",
    permission: PermissionFlagsBits.ViewAuditLog,

    options: [
        {
            type: "channel",
            name: "categorie",
            description: "Catégorie où seront créés les tickets",
            required: true
        },
        {
            type: "role",
            name: "role",
            description: "Rôle du staff qui gère les tickets",
            required: true
        },
        {
            type: "channel",
            name: "salon",
            description: "Salon où sera posté le message d'ouverture des tickets",
            required: true
        },
        {
            type: "channel",
            name: "logs",
            description: "Salon où seront envoyés les transcripts des tickets fermés",
            required: false
        },
        {
            type: "role",
            name: "role2",
            description: "Deuxième rôle staff (facultatif)",
            required: false
        },
        {
            type: "role",
            name: "role3",
            description: "Troisième rôle staff (facultatif)",
            required: false
        }
    ],

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        const guild = interaction.guild;
        const infosServeur = guild ? `${guild.name}\n\`${guild.id}\`` : "Inconnu";

        try {
            if (!guild) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            // ─── Vérification des permissions ────────────────────────────────
            if (!interaction.memberPermissions?.has(PermissionFlagsBits.ViewAuditLog)) {
                await logOwner(client, embedLog("❌ /setticket — permission refusée", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})\n\`${interaction.user.id}\``, inline: true },
                ]));
                return repondreEtEffacer(interaction, "❌ Tu n'as pas la permission d'utiliser cette commande.");
            }

            const categorie = interaction.options.getChannel("categorie");
            const salon = interaction.options.getChannel("salon");
            const logs = interaction.options.getChannel("logs");
            const roles = ["role", "role2", "role3"]
                .map((nom) => interaction.options.getRole(nom))
                .filter(Boolean);

            // ─── Vérification des choix ──────────────────────────────────────
            if (categorie.type !== ChannelType.GuildCategory) {
                return repondreEtEffacer(interaction, "❌ `categorie` doit être une **catégorie** de salons.");
            }
            if (salon.type !== ChannelType.GuildText && salon.type !== ChannelType.GuildAnnouncement) {
                return repondreEtEffacer(interaction, "❌ `salon` doit être un salon textuel.");
            }
            if (logs && logs.type !== ChannelType.GuildText && logs.type !== ChannelType.GuildAnnouncement) {
                return repondreEtEffacer(interaction, "❌ `logs` doit être un salon textuel.");
            }
            if (roles.some((r) => r.id === guild.id)) {
                return repondreEtEffacer(interaction, "❌ Le rôle @everyone ne peut pas être un rôle staff.");
            }

            const idsRoles = [...new Set(roles.map((r) => r.id))];

            // ─── Enregistrement en base ──────────────────────────────────────
            const ancienne = await getConfig(client, guild.id);

            // Nouveau salon : on supprime l'ancien message d'ouverture
            if (ancienne && ancienne.panelChannelID !== salon.id && ancienne.panelMessageID) {
                const ancienSalon = guild.channels.cache.get(ancienne.panelChannelID);
                const ancienMessage = await ancienSalon?.messages.fetch(ancienne.panelMessageID).catch(() => null);
                await ancienMessage?.delete().catch(() => {});
            }

            await requete(
                client,
                `INSERT INTO ticket_config (guildID, categoryID, logsChannelID, staffRoles, panelChannelID, compteur)
                 VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(numero), 0) FROM tickets WHERE guildID = ?))
                 ON DUPLICATE KEY UPDATE
                     categoryID = VALUES(categoryID),
                     logsChannelID = VALUES(logsChannelID),
                     staffRoles = VALUES(staffRoles),
                     panelChannelID = VALUES(panelChannelID)`,
                [guild.id, categorie.id, logs?.id ?? null, idsRoles.join(","), salon.id, guild.id]
            );

            if (ancienne && ancienne.panelChannelID !== salon.id) {
                await requete(client, "UPDATE ticket_config SET panelMessageID = NULL WHERE guildID = ?", [guild.id]);
            }

            // ─── Publication du message d'ouverture ──────────────────────────
            const row = await getConfig(client, guild.id);
            let panneau;
            let erreurPanneau = null;

            try {
                panneau = await publierPanneau(client, guild, row);
            } catch (err) {
                erreurPanneau = err.message;
                console.error("Erreur panneau /setticket :", err);
            }

            // ─── Avertissements sur les permissions du bot ───────────────────
            const bot = guild.members.me;
            const avertissements = [];

            const manquantesCategorie = permissionsManquantes(categorie, bot, [
                [PermissionFlagsBits.ViewChannel, "Voir le salon"],
                [PermissionFlagsBits.ManageChannels, "Gérer les salons"],
                [PermissionFlagsBits.SendMessages, "Envoyer des messages"],
                [PermissionFlagsBits.EmbedLinks, "Intégrer des liens"],
                [PermissionFlagsBits.ReadMessageHistory, "Voir les anciens messages"],
            ]);
            if (manquantesCategorie.length > 0) {
                avertissements.push(`⚠️ Permission(s) manquante(s) pour le bot dans la catégorie : ${manquantesCategorie.join(", ")}.`);
            }

            if (logs) {
                const manquantesLogs = permissionsManquantes(logs, bot, [
                    [PermissionFlagsBits.ViewChannel, "Voir le salon"],
                    [PermissionFlagsBits.SendMessages, "Envoyer des messages"],
                    [PermissionFlagsBits.EmbedLinks, "Intégrer des liens"],
                    [PermissionFlagsBits.AttachFiles, "Joindre des fichiers"],
                ]);
                if (manquantesLogs.length > 0) {
                    avertissements.push(`⚠️ Permission(s) manquante(s) pour le bot dans les logs : ${manquantesLogs.join(", ")}.`);
                }
            } else {
                avertissements.push("ℹ️ Aucun salon `logs` : les transcripts ne seront pas conservés sur le serveur.");
            }

            await logOwner(client, embedLog("✅ Configuration des tickets", "Green", [
                { name: "🏠 Serveur", value: infosServeur, inline: false },
                { name: "👤 Administrateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
                { name: "📂 Catégorie", value: `${categorie.name}\n\`${categorie.id}\``, inline: true },
                { name: "📨 Message d'ouverture", value: `<#${salon.id}>`, inline: true },
                { name: "📄 Logs", value: logs ? `<#${logs.id}>` : "Aucun", inline: true },
                { name: "🛡️ Rôles staff", value: idsRoles.map((id) => `<@&${id}>`).join(" "), inline: false },
            ]));

            let texte =
                `✅ Tickets configurés !\n\n` +
                `📂 Catégorie : <#${categorie.id}>\n` +
                `📨 Message d'ouverture : <#${salon.id}>${panneau ? ` (${panneau.action})` : ""}\n` +
                `📄 Logs : ${logs ? `<#${logs.id}>` : "aucun"}\n` +
                `🛡️ Staff : ${idsRoles.map((id) => `<@&${id}>`).join(" ")}`;

            if (erreurPanneau) {
                texte += `\n\n❌ Message d'ouverture non publié : ${erreurPanneau}.\n` +
                    `Il me faut « Voir le salon », « Envoyer des messages » et « Intégrer des liens » dans <#${salon.id}>, puis relance la commande.`;
            }
            if (avertissements.length > 0) texte += `\n\n${avertissements.join("\n")}`;

            return repondreEtEffacer(interaction, texte, (avertissements.length > 0 || erreurPanneau) ? 15000 : 8000);

        } catch (err) {
            console.error("Erreur inattendue /setticket :", err);

            await logOwner(client, embedLog("❌ /setticket — erreur inattendue", "Red", [
                { name: "🏠 Serveur", value: infosServeur, inline: true },
                { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));
            return repondreEtEffacer(interaction, "❌ Une erreur est survenue.");
        }
    }
};
