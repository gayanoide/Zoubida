const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { logOwner, embedLog } = require("../../Utils/logger");

const MAX_RAISON = 400;

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "unban",
    description: "Débannir une personne.",
    permission: PermissionFlagsBits.BanMembers,
    dm: false,
    category: "Admin",
    options: [
        {
            type: "string",
            name: "qui",
            description: "Qui ? (commence à taper un pseudo ou un ID)",
            required: true,
            autocomplete: true
        },
        {
            type: "string",
            name: "raison",
            description: "Raison ? (facultatif)",
            required: false,
            autocomplete: false
        },
    ],

    // ─── Autocomplétion : propose les membres bannis ─────────────────────────
    async autocomplete(client, interaction) {
        let choix = [];

        try {
            const guild = interaction.guild;
            if (!guild) return await interaction.respond([]);

            const recherche = interaction.options.getFocused().toLowerCase().trim();

            let bans;
            try {
                // Délai maximum de 2 s (Discord impose 3 s pour répondre)
                bans = await Promise.race([
                    guild.bans.fetch(),
                    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 2000))
                ]);
            } catch {
                bans = guild.bans.cache;
            }

            choix = bans
                .filter(b =>
                    recherche.length === 0 ||
                    b.user.username.toLowerCase().includes(recherche) ||
                    b.user.id.includes(recherche)
                )
                .first(25)
                .map(b => ({
                    name: `${b.user.username} (${b.user.id})`.slice(0, 100),
                    value: b.user.id
                }));
        } catch (err) {
            console.error("⚠️ Erreur autocomplete unban :", err.message);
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
            if (!interaction.guild) {
                return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
            }

            const infosServeur = `${interaction.guild.name}\n\`${interaction.guild.id}\``;

            if (!interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
                await logOwner(client, embedLog("❌ Unban — permission refusée", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                ]));
                return repondreEtEffacer(interaction, "❌ Vous n'avez pas la permission de débannir des membres.");
            }

            const saisie = interaction.options.getString("qui").trim();
            const raison = (interaction.options.getString("raison")?.trim() || "Aucune raison").slice(0, MAX_RAISON);

            // ─── Recherche du bannissement (ID de la liste, ou pseudo tapé) ───
            let ban = null;

            if (/^\d{17,20}$/.test(saisie)) {
                ban = await interaction.guild.bans.fetch(saisie).catch(() => null);
            } else {
                const bans = await interaction.guild.bans.fetch().catch(() => null);
                const trouves = bans?.filter(b => b.user.username.toLowerCase() === saisie.toLowerCase());

                if (trouves && trouves.size === 1) {
                    ban = trouves.first();
                } else if (trouves && trouves.size > 1) {
                    return repondreEtEffacer(interaction, "❌ Plusieurs bannis correspondent. Choisis la personne dans la liste proposée.");
                }
            }

            if (!ban) {
                return repondreEtEffacer(interaction, "❌ Cette personne n'est pas bannie : choisis un membre dans la liste proposée.");
            }

            const user = ban.user;

            // ─── Débannissement ──────────────────────────────────────────────
            try {
                await interaction.guild.members.unban(user.id, `${raison} (par ${interaction.user.username})`.slice(0, 500));
            } catch (err) {
                console.error("Erreur unban :", err);

                await logOwner(client, embedLog("⚠️ Unban — échec", "Orange", [
                    { name: "🏠 Serveur", value: infosServeur, inline: true },
                    { name: "🛠️ Modérateur", value: `<@${interaction.user.id}>`, inline: true },
                    { name: "👤 Cible", value: `${user.username}\n\`${user.id}\``, inline: false },
                    { name: "❗ Erreur", value: err.message, inline: false },
                ]));

                return repondreEtEffacer(interaction, "❌ Une erreur est survenue lors du déban (vérifie que j'ai la permission de bannir des membres).");
            }

            // ─── Log en MP ───────────────────────────────────────────────────
            await logOwner(client, embedLog("🧾 Journal de modération — Unban", "Green", [
                { name: "🏠 Serveur", value: infosServeur, inline: false },
                { name: "👤 Utilisateur débanni", value: `<@${user.id}> (${user.username})\n\`${user.id}\``, inline: false },
                { name: "🛠️ Modérateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
                { name: "📄 Raison", value: raison, inline: false },
            ]));

            await repondreEtEffacer(interaction, `✅ **${user.username}** a été débanni.\n**Raison :** ${raison}`);

        } catch (err) {
            console.error("Erreur inattendue /unban :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur inattendue est survenue.");
        }
    }
};