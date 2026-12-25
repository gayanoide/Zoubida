const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../../config");
const secure = require("../../secure/secure");
const { logOwner, embedLog } = require("../../Utils/logger");

// L'API du panel est-elle configurée ?
const API_PRETE = Boolean(secure.ptero_url && secure.ptero_key && secure.ptero_server_id);

// Délai minimum depuis le dernier démarrage (en secondes)
// Avec l'API : simple protection contre les boucles. Sans API : règle des 60 s de Pterodactyl.
const DELAI_MINIMUM = API_PRETE ? 30 : 90;

const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Compare deux ID en texte (évite les soucis si Owner_ID est écrit sans guillemets)
function estProprietaireBot(userId) {
    return String(userId) === String(config.Owner_ID);
}

// 95 → "1 min 35 s"
function formaterDuree(secondes) {
    const min = Math.floor(secondes / 60);
    const sec = secondes % 60;
    if (min === 0) return `${sec} s`;
    if (sec === 0) return `${min} min`;
    return `${min} min ${sec} s`;
}

// Demande un redémarrage propre au panel Pterodactyl
async function redemarrerViaPanel() {
    const reponse = await fetch(
        `${secure.ptero_url.replace(/\/$/, "")}/api/client/servers/${secure.ptero_server_id}/power`,
        {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${secure.ptero_key}`,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            body: JSON.stringify({ signal: "restart" }),
            signal: AbortSignal.timeout(10000),
        }
    );

    if (!reponse.ok) {
        const detail = await reponse.text().catch(() => "");
        throw new Error(`Panel : HTTP ${reponse.status} ${detail.slice(0, 200)}`);
    }
}

module.exports = {
    name: "restart",
    description: "Redémarre le bot (propriétaire du bot uniquement).",
    permission: PermissionFlagsBits.Administrator,
    dm: true,
    category: "Owner",

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        const repondre = (contenu) => interaction.editReply({ content: contenu }).catch(() => {});
        const effacerApres = (delai) => setTimeout(() => interaction.deleteReply().catch(() => {}), delai);

        const lieu = interaction.guild
            ? `${interaction.guild.name}\n\`${interaction.guild.id}\``
            : "Message privé";

        try {
            // ─── Réservé au propriétaire du bot ──────────────────────────────
            if (!estProprietaireBot(interaction.user.id)) {
                await logOwner(client, embedLog("❌ /restart — tentative refusée", "Orange", [
                    { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                    { name: "📍 Lancée depuis", value: lieu, inline: true },
                ]));
                return repondre("❌ Cette commande est réservée au propriétaire du bot.");
            }

            // ─── Sécurité : décompte puis redémarrage automatique ────────────
            let attenteAutomatique = false;
            let restant = Math.ceil(DELAI_MINIMUM - process.uptime());

            if (restant > 0) {
                attenteAutomatique = true;

                while (restant > 0) {
                    await repondre(
                        `⏳ Le bot a redémarré il y a ${formaterDuree(Math.floor(process.uptime()))}.\n` +
                        `Redémarrage automatique dans **${restant}**...`
                    );
                    await attendre(1000);
                    restant = Math.ceil(DELAI_MINIMUM - process.uptime());
                }
            }

            const ecoule = Math.floor(process.uptime());

            // ─── Log en MP ───────────────────────────────────────────────────
            await logOwner(client, embedLog("🔄 Redémarrage du bot", "Blue", [
                { name: "🛠️ Commande lancée par", value: `<@${interaction.user.id}>`, inline: true },
                { name: "📍 Lancée depuis", value: lieu, inline: true },
                { name: "⏱️ En ligne depuis", value: formaterDuree(ecoule), inline: true },
                { name: "⚙️ Méthode", value: API_PRETE ? "Panel (propre)" : "process.exit (crash)", inline: true },
                { name: "⏳ Après décompte", value: attenteAutomatique ? "Oui" : "Non", inline: true },
            ]));

            await repondre("🔄 Redémarrage du bot en cours...");
            console.log("🔄 Redémarrage demandé par le propriétaire.");

            // Le message est supprimé avant la coupure
            effacerApres(3000);

            setTimeout(async () => {
                if (API_PRETE) {
                    try {
                        await redemarrerViaPanel();
                        return; // Le panel arrête puis relance le bot
                    } catch (err) {
                        console.error("⚠️ Redémarrage via le panel impossible, repli sur process.exit :", err.message);
                    }
                }
                process.exit(1);
            }, 4000);

        } catch (err) {
            console.error("Erreur inattendue /restart :", err);
            await repondre("❌ Une erreur inattendue est survenue.");
        }
    }
};