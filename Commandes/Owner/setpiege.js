const { ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");
const { logOwner, embedLog } = require("../../Utils/logger");
const { getSalon, definir, retirer } = require("../../Utils/piege");

// Image du panneau interdit (modifiable via config.ImagePiege)
const IMAGE_PIEGE = config.ImagePiege
    ?? "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/26d4.png";

// Compare deux ID en texte (évite les soucis si Owner_ID est écrit sans guillemets)
function estProprietaireBot(userId) {
    return String(userId) === String(config.Owner_ID);
}

// ─── Répond puis supprime le message après quelques secondes ─────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content, allowedMentions: { parse: [] } }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// ─── Embed d'avertissement posté dans le salon piège ─────────────────────────
function embedAvertissement() {
    return new EmbedBuilder()
        .setColor("Red")
        .setTitle("NE PAS ENVOYER DE MESSAGES DANS CE CANAL")
        .setDescription(
            "Ce canal est utilisé pour repérer les robots spammeurs. " +
            "Tout message envoyé ici entraînera un bannissement temporaire, " +
            "et tout ce que vous aurez publié sera supprimé avec vous."
        )
        .setThumbnail(IMAGE_PIEGE);
}

module.exports = {
    name: "setpiege",
    description: "Définit le salon piège du serveur (propriétaire du bot uniquement).",
    permission: PermissionFlagsBits.Administrator,
    dm: false,
    category: "Owner",
    options: [
        {
            type: "channel",
            name: "salon",
            description: "Salon piège (laisser vide pour voir le salon actuel)",
            required: false
        },
        {
            type: "boolean",
            name: "desactiver",
            description: "Désactiver le salon piège de ce serveur",
            required: false
        },
    ],

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        try {
            if (!interaction.guild) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            const guild = interaction.guild;
            const infosServeur = `${guild.name}\n\`${guild.id}\``;

            // ─── Réservé au propriétaire du bot ──────────────────────────────
            if (!estProprietaireBot(interaction.user.id)) {
                await logOwner(client, embedLog("❌ /setpiege — tentative refusée", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                ]));
                return repondreEtEffacer(interaction, "❌ Cette commande est réservée au propriétaire du bot.");
            }

            const salon = interaction.options.getChannel("salon");
            const desactiver = interaction.options.getBoolean("desactiver") ?? false;
            const actuel = await getSalon(client, guild.id);

            // ─── Désactivation ───────────────────────────────────────────────
            if (desactiver) {
                if (!actuel) return repondreEtEffacer(interaction, "ℹ️ Aucun salon piège n'est défini sur ce serveur.");

                await retirer(client, guild.id);

                if (guild.id !== config.Server.DCC) {
                    await logOwner(client, embedLog("🪤 Salon piège désactivé", "Orange", [
                        { name: "🏠 Serveur", value: infosServeur, inline: false },
                        { name: "📍 Ancien salon", value: `<#${actuel}>`, inline: true },
                    ]));
                }
                return repondreEtEffacer(interaction, "✅ Salon piège désactivé sur ce serveur.");
            }

            // ─── Affichage du salon actuel ───────────────────────────────────
            if (!salon) {
                return repondreEtEffacer(
                    interaction,
                    actuel
                        ? `🪤 Salon piège actuel : <#${actuel}>`
                        : "ℹ️ Aucun salon piège défini. Utilise l'option `salon` pour en choisir un."
                );
            }

            // ─── Vérification du salon choisi ────────────────────────────────
            if (salon.type !== ChannelType.GuildText && salon.type !== ChannelType.GuildAnnouncement) {
                return repondreEtEffacer(interaction, "❌ Choisis un salon textuel.");
            }

            if (salon.guildId !== guild.id) {
                return repondreEtEffacer(interaction, "❌ Ce salon n'appartient pas à ce serveur.");
            }

            const permissionsBot = guild.members.me.permissions;
            const manquantes = [];
            if (!permissionsBot.has(PermissionFlagsBits.BanMembers)) manquantes.push("Bannir des membres");
            if (!permissionsBot.has(PermissionFlagsBits.ManageMessages)) manquantes.push("Gérer les messages");

            // ─── Enregistrement ──────────────────────────────────────────────
            await definir(client, guild.id, salon.id);

            // ─── Envoi de l'embed d'avertissement dans le salon ──────────────
            let embedEnvoye = true;
            const permissionsSalon = salon.permissionsFor(guild.members.me);

            if (!permissionsSalon?.has([
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.EmbedLinks,
            ])) {
                embedEnvoye = false;
            } else {
                try {
                    await salon.send({ embeds: [embedAvertissement()] });
                } catch (err) {
                    embedEnvoye = false;
                    console.error("⚠️ Impossible d'envoyer l'embed du salon piège :", err.message);
                }
            }

            if (guild.id !== config.Server.DCC) {
                await logOwner(client, embedLog("🪤 Salon piège défini", "Green", [
                    { name: "🏠 Serveur", value: infosServeur, inline: false },
                    { name: "📍 Salon", value: `<#${salon.id}>\n\`${salon.id}\``, inline: true },
                    { name: "🛠️ Défini par", value: `<@${interaction.user.id}>`, inline: true },
                    { name: "📨 Embed d'avertissement", value: embedEnvoye ? "Envoyé" : "Non envoyé", inline: true },
                ]));
            }

            let texte = `✅ Salon piège défini : <#${salon.id}>`;
            if (!embedEnvoye) {
                texte += "\n⚠️ Embed non envoyé : il me faut « Voir le salon », « Envoyer des messages » et « Intégrer des liens » dans ce salon.";
            }
            if (manquantes.length > 0) {
                texte += `\n⚠️ Permission(s) manquante(s) pour le bot : ${manquantes.join(", ")}.`;
            }

            return repondreEtEffacer(interaction, texte, (manquantes.length > 0 || !embedEnvoye) ? 10000 : 5000);

        } catch (err) {
            console.error("Erreur /setpiege :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur est survenue.");
        }
    }
};