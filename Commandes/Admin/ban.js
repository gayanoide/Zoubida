const Discord = require("discord.js");
const { EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { logOwner, embedLog } = require("../../Utils/logger");

const MAX_RAISON = 400;

// Peut-on bannir "cible" ? (utilisé par l'autocomplétion et par la commande)
function verifierCible(client, interaction, cible) {
    const guild = interaction.guild;

    if (cible.id === interaction.user.id) return "Vous ne pouvez pas vous bannir vous-même.";
    if (cible.id === client.user.id) return "Je ne peux pas me bannir moi-même.";
    if (cible.id === guild.ownerId) return "Impossible de bannir le propriétaire du serveur.";

    const estProprietaire = interaction.user.id === guild.ownerId;
    if (!estProprietaire && interaction.member.roles.highest.comparePositionTo(cible.roles.highest) <= 0) {
        return "Vous ne pouvez pas bannir un membre de rang égal ou supérieur au vôtre.";
    }

    if (!cible.bannable) {
        return "Je ne peux pas bannir ce membre (permissions insuffisantes ou rôle supérieur au mien).";
    }

    return null;
}

module.exports = {
    name: "ban",
    description: "Bannir une personne.",
    permission: PermissionFlagsBits.BanMembers,
    dm: false,
    category: "Administration",
    options: [
        {
            type: "string",
            name: "qui",
            description: "Qui ? (commence à taper un pseudo)",
            required: true,
            autocomplete: true
        },
        {
            type: "string",
            name: "raison",
            description: "Raison ?",
            required: true,
            autocomplete: false
        },
    ],

    // ─── Autocomplétion : propose les membres bannables ──────────────────────
    async autocomplete(client, interaction) {
        let choix = [];

        try {
            const guild = interaction.guild;
            if (!guild || !interaction.member) return await interaction.respond([]);

            const recherche = interaction.options.getFocused().toLowerCase().trim();

            let membres = guild.members.cache;
            if (recherche.length > 0) {
                try {
                    // Délai maximum de 2 s (Discord impose 3 s pour répondre)
                    membres = await Promise.race([
                        guild.members.fetch({ query: recherche, limit: 50 }),
                        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 2000))
                    ]);
                } catch {
                    membres = guild.members.cache;
                }
            }

            choix = membres
                .filter(m => verifierCible(client, interaction, m) === null)
                .filter(m =>
                    recherche.length === 0 ||
                    m.user.username.toLowerCase().includes(recherche) ||
                    m.displayName.toLowerCase().includes(recherche)
                )
                .first(25)
                .map(m => ({
                    name: `${m.displayName} (@${m.user.username})`.slice(0, 100),
                    value: m.id
                }));
        } catch (err) {
            console.error("⚠️ Erreur autocomplete ban :", err.message);
        }

        try {
            await interaction.respond(choix);
        } catch {
            // L'interaction a expiré : rien à faire
        }
    },

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        const repondre = (contenu) =>
            interaction.editReply(typeof contenu === "string" ? { content: contenu } : contenu).catch(() => {});

        try {
            if (!interaction.guild || !interaction.member) {
                return repondre("❌ Cette commande ne fonctionne que dans un serveur.");
            }

            if (!interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
                await logOwner(client, embedLog("❌ Ban — permission refusée", "Orange", [
                    { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                ]));
                return repondre("❌ Vous n'avez pas la permission de bannir des membres.");
            }

            const saisie = interaction.options.getString("qui").trim();
            const raison = interaction.options.getString("raison").trim().slice(0, MAX_RAISON);

            // ─── Recherche du membre (ID de la liste, ou pseudo tapé à la main) ───
            let membre = null;

            if (/^\d{17,20}$/.test(saisie)) {
                membre = await interaction.guild.members.fetch(saisie).catch(() => null);
            } else {
                const trouves = await interaction.guild.members.fetch({ query: saisie, limit: 5 }).catch(() => null);
                if (trouves && trouves.size === 1) {
                    membre = trouves.first();
                } else if (trouves && trouves.size > 1) {
                    return repondre("❌ Plusieurs membres correspondent. Choisis la personne dans la liste proposée.");
                }
            }

            if (!membre) {
                return repondre("❌ Membre introuvable : choisis un membre dans la liste proposée.");
            }

            // ─── Vérifications de sécurité ───────────────────────────────────
            const erreur = verifierCible(client, interaction, membre);
            if (erreur) return repondre(`❌ ${erreur}`);

            // ─── Bannissement ────────────────────────────────────────────────
            const user = membre.user;

            try {
                await interaction.guild.members.ban(user.id, {
                    reason: `${raison} (par ${interaction.user.username})`.slice(0, 500)
                });
            } catch (err) {
                console.error("Erreur ban :", err);

                await logOwner(client, embedLog("⚠️ Ban — échec", "Orange", [
                    { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: true },
                    { name: "🛠️ Modérateur", value: `<@${interaction.user.id}>`, inline: true },
                    { name: "👤 Cible", value: `<@${user.id}> (${user.username})`, inline: false },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]));

                return repondre("❌ Une erreur est survenue lors du ban.");
            }

            // ─── Réponse au modérateur ───────────────────────────────────────
            const embed = new EmbedBuilder()
                .setTitle("Membre banni ✅")
                .setColor("Red")
                .setDescription(`**${user.username}** a été banni.\n**Raison :** ${raison}`)
                .setTimestamp();

            await repondre({ embeds: [embed] });

            // ─── Log en MP ───────────────────────────────────────────────────
            await logOwner(client, embedLog("🧾 Journal de modération — Ban", "Red", [
                { name: "🏠 Serveur", value: `${interaction.guild.name}\n\`${interaction.guild.id}\``, inline: false },
                { name: "👤 Utilisateur banni", value: `<@${user.id}> (${user.username})\n\`${user.id}\``, inline: false },
                { name: "🛠️ Modérateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
                { name: "📄 Raison", value: raison, inline: false },
            ]));

        } catch (err) {
            console.error("Erreur inattendue /ban :", err);
            await repondre("❌ Une erreur inattendue est survenue.");
        }
    }
};