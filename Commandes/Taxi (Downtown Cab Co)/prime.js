const Discord = require("discord.js");
const { EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");

// Plafond de noms affichés pour les DM échoués (sécurité)
const MAX_ECHECS_AFFICHES = 25;

// Verrou : empêche deux diffusions simultanées (évite les DM en double)
let diffusionEnCours = false;

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, options, delai = 5000) {
    const contenu = typeof options === "string" ? { content: options } : options;
    await interaction.editReply(contenu).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

module.exports = {
    name: "prime",
    description: "Prévient les employés qu'une personne est dispo pour les primes.",
    permission: PermissionFlagsBits.ViewAuditLog,
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],
    options: [
        {
            type: "string",
            name: "heure",
            description: "Jusqu'à quelle heure ?",
            required: true,
            autocomplete: false
        },
    ],

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        if (!interaction.guild) {
            return repondreEtEffacer(interaction, "❌ Cette commande ne fonctionne que dans un serveur.");
        }

        if (diffusionEnCours) {
            return repondreEtEffacer(interaction, "⏳ Une diffusion de primes est déjà en cours, patiente quelques instants.");
        }
        diffusionEnCours = true;

        try {
            const heure = interaction.options.getString("heure").trim().slice(0, 50);
            const guild = interaction.guild;

            // Récupérer tous les membres du serveur
            await guild.members.fetch();

            // Rôles de l'entreprise (config.RolesEntreprise) présents sur le serveur
            const idsRoles = config.RolesEntreprise.filter((id) => {
                if (!id || !guild.roles.cache.has(id)) {
                    console.warn(`[prime] Rôle ${id} introuvable sur le serveur, ignoré.`);
                    return false;
                }
                return true;
            });

            if (idsRoles.length === 0) {
                return await repondreEtEffacer(interaction, "❌ Aucun des rôles à notifier n'a été trouvé.");
            }

            // Fusionner les membres des rôles, sans doublons et sans les bots
            const membresDM = new Discord.Collection();
            for (const roleId of idsRoles) {
                guild.roles.cache.get(roleId).members.forEach((membre) => {
                    if (!membre.user.bot) membresDM.set(membre.id, membre);
                });
            }

            // ─── Embeds (salon + DM) ─────────────────────────────────────────
            const embedSalon = new EmbedBuilder()
                .setTitle(guild.name)
                .setDescription(
                    `<@${interaction.user.id}> est au taxi jusqu'à **${heure}**\n` +
                    `si vous souhaitez récupérer vos primes ! Munissez-vous de votre carte d'identité svp !`
                );

            const embedDM = new EmbedBuilder()
                .setColor("#d6c100")
                .setTitle(guild.name)
                .setDescription(`Quelqu'un est disponible jusqu'à **${heure}** directement au dépôt pour vos primes !`)
                .setThumbnail(guild.iconURL())
                .setFooter({ text: guild.name, iconURL: guild.iconURL() ?? undefined });

            // ─── Envoi des DM ────────────────────────────────────────────────
            let envoyes = 0;
            const echecs = [];

            for (const [id, membre] of membresDM) {
                try {
                    await membre.send({ embeds: [embedDM] });
                    envoyes++;
                } catch {
                    console.log(`Impossible d'envoyer un MP à ${membre.user.username}`);
                    echecs.push(id);
                }
            }

            // Liste des DM échoués, prête à être affichée (vide si aucun échec)
            let listeEchecs = echecs
                .slice(0, MAX_ECHECS_AFFICHES)
                .map((id) => `• <@${id}>`)
                .join("\n");

            if (echecs.length > MAX_ECHECS_AFFICHES) {
                listeEchecs += `\n… et ${echecs.length - MAX_ECHECS_AFFICHES} autre(s)`;
            }

            // ─── Salon des primes ────────────────────────────────────────────
            const salonPrimes = guild.channels.cache.get(config.DCC.Primes);
            if (salonPrimes) {
                try {
                    await salonPrimes.send({
                        content: `|| ${idsRoles.map((id) => `<@&${id}>`).join(" ")} ||`,
                        embeds: [embedSalon],
                        allowedMentions: { roles: idsRoles }
                    });
                } catch (err) {
                    console.error("⚠️ Impossible d'envoyer dans le salon des primes :", err.message);
                }
            } else {
                console.log("Le salon config.DCC.Primes est introuvable.");
            }

            // ─── Salon des logs ──────────────────────────────────────────────
            const salonLogs = guild.channels.cache.get(config.DCC.Logs);
            if (salonLogs) {
                const embedLogs = new EmbedBuilder()
                    .setTitle(guild.name)
                    .setDescription(
                        `<@${interaction.user.id}> est dispo pour les primes jusqu'à ${heure} !\n\n` +
                        (echecs.length > 0
                            ? `⚠️ Les personnes suivantes n'ont pas reçu la notif :\n${listeEchecs}`
                            : `✅ Tout le monde a reçu la notif.`)
                    );

                try {
                    await salonLogs.send({ embeds: [embedLogs], allowedMentions: { parse: [] } });
                } catch (err) {
                    console.error("⚠️ Impossible d'envoyer le log /prime :", err.message);
                }
            } else {
                console.log("Le salon config.DCC.Logs est introuvable.");
            }

            // ─── Confirmation ────────────────────────────────────────────────
            await repondreEtEffacer(interaction, {
                content:
                    `✅ Notifications envoyées !\n` +
                    `📨 ${envoyes} DM envoyés\n` +
                    `❌ ${echecs.length} DM échoués`,
                allowedMentions: { parse: [] }
            });

        } catch (err) {
            if (err.code === 10062) {
                console.warn("[prime] Interaction expirée (10062) : aucune notification envoyée.");
                return;
            }

            console.error("Erreur /prime :", err);
            await repondreEtEffacer(interaction, "❌ Une erreur est survenue lors de l'exécution de la commande.");
        } finally {
            diffusionEnCours = false;
        }
    }
};