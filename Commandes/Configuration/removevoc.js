const { ChannelType, PermissionFlagsBits, MessageFlags } = require("discord.js");
const { logOwner, embedLog } = require("../../Utils/logger");

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// ─── Requête SQL en Promise ──────────────────────────────────────────────────
function requete(client, sql, params = []) {
    return new Promise((resolve, reject) => {
        client.db.query(sql, params, (err, result) => {
            if (err) return reject(err);
            resolve(result);
        });
    });
}

module.exports = {
    name: "removevoc",
    description: "Retirer un salon de création de vocaux privés.",
    dm: false,
    category: "Administration",
    permission: PermissionFlagsBits.ViewAuditLog,

    options: [
        {
            type: "string",
            name: "channel",
            description: "Le salon vocal à retirer",
            required: true,
            autocomplete: true
        }
    ],

    // ─── Autocomplétion des salons vocaux ────────────────────────────────────
    async autocomplete(client, interaction) {
        try {
            const guild = interaction.guild;

            if (!guild) {
                return await interaction.respond([]);
            }

            const focused = interaction.options.getFocused(true);

            if (focused.name !== "channel") {
                return await interaction.respond([]);
            }

            const recherche = focused.value.toLowerCase();

            const choix = guild.channels.cache
                .filter(channel =>
                    channel.type === ChannelType.GuildVoice &&
                    channel.name.toLowerCase().includes(recherche)
                )
                .first(25)
                .map(channel => ({
                    name: channel.name.slice(0, 100),
                    value: channel.id
                }));

            await interaction.respond(choix);
        } catch (err) {
            console.error("⚠️ Erreur autocomplete /removevoc :", err.message);
        }
    },

    // ─── Exécution de la commande ────────────────────────────────────────────
    async run(client, interaction) {
        await interaction.deferReply({
            flags: MessageFlags.Ephemeral
        }).catch(() => {});

        const infosServeur = interaction.guild
            ? `${interaction.guild.name}\n\`${interaction.guild.id}\``
            : "Inconnu";

        try {
            // ─── Vérification du serveur ─────────────────────────────────────
            if (!interaction.guild) {
                return repondreEtEffacer(
                    interaction,
                    "❌ Cette commande fonctionne uniquement dans un serveur."
                );
            }

            // ─── Vérification des permissions ────────────────────────────────
            if (
                !interaction.memberPermissions?.has(
                    PermissionFlagsBits.ViewAuditLog
                )
            ) {
                await logOwner(
                    client,
                    embedLog("❌ /removevoc — permission refusée", "Orange", [
                        {
                            name: "🏠 Serveur",
                            value: infosServeur,
                            inline: true
                        },
                        {
                            name: "👤 Utilisateur",
                            value: `<@${interaction.user.id}> (${interaction.user.username})\n\`${interaction.user.id}\``,
                            inline: true
                        },
                        {
                            name: "ℹ️ Détail",
                            value: "A tenté d'utiliser `/removevoc` sans avoir la permission de voir les logs.",
                            inline: false
                        }
                    ])
                );

                return repondreEtEffacer(
                    interaction,
                    "❌ Tu n'as pas la permission d'utiliser cette commande."
                );
            }

            // ─── Récupération des informations ───────────────────────────────
            const guildID = interaction.guild.id;
            const channelID = interaction.options.getString("channel").trim();

            const salon = interaction.guild.channels.cache.get(channelID);

            // ─── Vérification du salon vocal ────────────────────────────────
            if (!salon || salon.type !== ChannelType.GuildVoice) {
                await logOwner(
                    client,
                    embedLog("❌ /removevoc — salon invalide", "Orange", [
                        {
                            name: "🏠 Serveur",
                            value: infosServeur,
                            inline: true
                        },
                        {
                            name: "👤 Utilisateur",
                            value: `<@${interaction.user.id}> (${interaction.user.username})`,
                            inline: true
                        },
                        {
                            name: "🔊 Salon saisi",
                            value: channelID,
                            inline: false
                        }
                    ])
                );

                return repondreEtEffacer(
                    interaction,
                    "❌ Choisis un salon vocal valide dans la liste proposée."
                );
            }

            // ─── Suppression en base de données ──────────────────────────────
            let result;

            try {
                result = await requete(
                    client,
                    `DELETE FROM privatevoc
                     WHERE guildID = ? AND channelID = ?`,
                    [guildID, channelID]
                );
            } catch (err) {
                console.error("Erreur DB /removevoc :", err);

                await logOwner(
                    client,
                    embedLog("❌ /removevoc — erreur SQL", "Red", [
                        {
                            name: "🏠 Serveur",
                            value: infosServeur,
                            inline: true
                        },
                        {
                            name: "👤 Utilisateur",
                            value: `<@${interaction.user.id}> (${interaction.user.username})`,
                            inline: true
                        },
                        {
                            name: "🔊 Salon",
                            value: `${salon.name}\n\`${channelID}\``,
                            inline: false
                        },
                        {
                            name: "❗ Erreur",
                            value: err.message,
                            inline: false
                        }
                    ])
                );

                return repondreEtEffacer(
                    interaction,
                    "❌ Impossible de retirer ce salon de la configuration."
                );
            }

            // ─── Vérification de la suppression ──────────────────────────────
            if (result.affectedRows === 0) {
                return repondreEtEffacer(
                    interaction,
                    "❌ Ce salon vocal n'est pas configuré pour les vocaux privés."
                );
            }

            // ─── Logs de réussite ────────────────────────────────────────────
            await logOwner(
                client,
                embedLog("✅ /removevoc — configuration retirée", "Green", [
                    {
                        name: "🏠 Serveur",
                        value: infosServeur,
                        inline: false
                    },
                    {
                        name: "👤 Administrateur",
                        value: `<@${interaction.user.id}> (${interaction.user.username})`,
                        inline: false
                    },
                    {
                        name: "🔊 Salon retiré",
                        value: `${salon.name}\n\`${channelID}\``,
                        inline: false
                    }
                ])
            );

            // ─── Réponse finale ──────────────────────────────────────────────
            return repondreEtEffacer(
                interaction,
                `✅ Le salon vocal a bien été retiré de la configuration !\n\n` +
                `🔊 Salon : <#${channelID}>`
            );

        } catch (err) {
            console.error("Erreur inattendue /removevoc :", err);

            await logOwner(
                client,
                embedLog("❌ /removevoc — erreur inattendue", "Red", [
                    {
                        name: "🏠 Serveur",
                        value: infosServeur,
                        inline: true
                    },
                    {
                        name: "👤 Utilisateur",
                        value: `<@${interaction.user.id}> (${interaction.user.username})`,
                        inline: true
                    },
                    {
                        name: "❗ Erreur",
                        value: err.message,
                        inline: false
                    }
                ])
            );

            return repondreEtEffacer(
                interaction,
                "❌ Une erreur inattendue est survenue."
            );
        }
    }
};
