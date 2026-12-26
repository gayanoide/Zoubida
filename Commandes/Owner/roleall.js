
const { MessageFlags } = require("discord.js");
const config = require("../../config");
const { logOwner, embedLog } = require("../../Utils/logger");

// Vérification du propriétaire
function estProprietaireBot(userId) {
    return String(userId) === String(config.Owner_ID);
}

module.exports = {
    name: "roleall",
    description: "Donne un rôle à tous les membres d'un serveur.",
    permission: "Aucune",
    dm: true,
    category: "Owner",

    options: [
        {
            type: "string",
            name: "serveur",
            description: "Serveur concerné",
            required: true,
            autocomplete: true
        },
        {
            type: "string",
            name: "role",
            description: "Rôle à attribuer",
            required: true,
            autocomplete: true
        }
    ],

    // ─── Autocomplétion ─────────────────────────────────────
    async autocomplete(client, interaction) {
        try {
            if (!estProprietaireBot(interaction.user.id)) {
                return await interaction.respond([]);
            }

            const focused = interaction.options.getFocused(true);
            const recherche = focused.value.toLowerCase().trim();

            // Autocomplétion des serveurs
            if (focused.name === "serveur") {
                const choix = [...client.guilds.cache.values()]
                    .filter(g =>
                        recherche.length === 0 ||
                        g.name.toLowerCase().includes(recherche) ||
                        g.id.includes(recherche)
                    )
                    .slice(0, 25)
                    .map(g => ({
                        name: `${g.name} (${g.memberCount} membres)`.slice(0, 100),
                        value: g.id
                    }));

                return await interaction.respond(choix);
            }

            // Autocomplétion des rôles
            if (focused.name === "role") {
                const guildId = interaction.options.getString("serveur");
                const guild = client.guilds.cache.get(guildId);

                if (!guild) {
                    return await interaction.respond([]);
                }

                const choix = [...guild.roles.cache.values()]
                    .filter(role =>
                        role.id !== guild.id &&
                        !role.managed &&
                        (recherche.length === 0 ||
                        role.name.toLowerCase().includes(recherche) ||
                        role.id.includes(recherche))
                    )
                    .slice(0, 25)
                    .map(role => ({
                        name: role.name.slice(0, 100),
                        value: role.id
                    }));

                return await interaction.respond(choix);
            }

        } catch (err) {
            console.error("⚠️ Erreur autocomplete /roleall :", err.message);
        }
    },

    async run(client, interaction) {
        await interaction.deferReply({
            flags: MessageFlags.Ephemeral
        }).catch(() => {});

        const repondre = (contenu) =>
            interaction.editReply({ content: contenu }).catch(() => {});

        try {
            // ─── Vérification propriétaire ───────────────────
            if (!estProprietaireBot(interaction.user.id)) {
                await logOwner(client, embedLog(
                    "❌ /roleall — tentative refusée",
                    "Orange",
                    [
                        {
                            name: "👤 Utilisateur",
                            value: `<@${interaction.user.id}>`,
                            inline: true
                        }
                    ]
                ));

                return repondre(
                    "❌ Cette commande est réservée au propriétaire du bot."
                );
            }

            // ─── Récupération des options ────────────────────
            const guildId = interaction.options.getString("serveur");
            const roleId = interaction.options.getString("role");

            const guild = client.guilds.cache.get(guildId);

            if (!guild) {
                return repondre("❌ Serveur introuvable.");
            }

            const role = guild.roles.cache.get(roleId);

            if (!role) {
                return repondre("❌ Rôle introuvable sur ce serveur.");
            }

            // ─── Vérifications ──────────────────────────────
            const botMember = await guild.members.fetchMe();

            if (!botMember.permissions.has("ManageRoles")) {
                return repondre(
                    "❌ Je n'ai pas la permission Gérer les rôles sur ce serveur."
                );
            }

            if (!role.editable) {
                return repondre(
                    "❌ Je ne peux pas attribuer ce rôle. Vérifie ma hiérarchie de rôles."
                );
            }

            // ─── Confirmation des informations ──────────────
            await repondre(
                `⏳ Attribution du rôle **${role.name}** en cours sur **${guild.name}**...\n` +
                `👥 Membres du serveur : **${guild.memberCount}**`
            );

            // ─── Récupération des membres ────────────────────
            const membres = await guild.members.fetch();

            let succes = 0;
            let echecs = 0;
            let ignores = 0;

            // ─── Attribution du rôle ─────────────────────────
            for (const membre of membres.values()) {
                if (membre.user.bot || membre.roles.cache.has(role.id)) {
                    ignores++;
                    continue;
                }

                try {
                    await membre.roles.add(
                        role,
                        `Attribution globale par ${interaction.user.username}`
                    );

                    succes++;
                } catch (err) {
                    echecs++;
                    console.error(
                        `Erreur attribution rôle à ${membre.user.tag} :`,
                        err.message
                    );
                }
            }

            // ─── Résultat ────────────────────────────────────
            await repondre(
                `✅ **Attribution terminée !**\n\n` +
                `🏠 Serveur : **${guild.name}**\n` +
                `🎭 Rôle : **${role.name}**\n\n` +
                `✅ Rôles attribués : **${succes}**\n` +
                `⏭️ Membres ignorés : **${ignores}**\n` +
                `❌ Échecs : **${echecs}**`
            );

            // ─── Logs propriétaire ──────────────────────────
            await logOwner(client, embedLog(
                "🎭 Attribution globale",
                "Green",
                [
                    {
                        name: "🏠 Serveur",
                        value: `${guild.name}\n\`${guild.id}\``,
                        inline: false
                    },
                    {
                        name: "🎭 Rôle attribué",
                        value: `${role.name}\n\`${role.id}\``,
                        inline: true
                    },
                    {
                        name: "👤 Commande lancée par",
                        value: `<@${interaction.user.id}>`,
                        inline: true
                    },
                    {
                        name: "✅ Réussites",
                        value: `${succes}`,
                        inline: false
                    },
                    {
                        name: "⏭️ Ignorés",
                        value: `${ignores}`,
                        inline: false
                    },
                    {
                        name: "❌ Échecs",
                        value: `${echecs}`,
                        inline: false
                    }
                ]
            ));

            console.log(
                `🎭 /roleall : ${role.name} attribué sur ${guild.name} | ${succes} réussites | ${echecs} échecs`
            );

        } catch (err) {
            console.error("Erreur inattendue /roleall :", err);
            await repondre("❌ Une erreur inattendue est survenue.");
        }
    }
};
