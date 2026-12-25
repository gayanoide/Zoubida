/**
 * primeScheduler.js
 * Envoie automatiquement config.messageprime chaque semaine,
 * le jour / l'heure / la minute définis dans config.js (dayprime, hourprime, minuteprime).
 *
 * Utilisation (dans Events/ready.js) :
 *   const demarrerPrimeScheduler = require("../Fonctions/primeScheduler");
 *   demarrerPrimeScheduler(client);
 */

const config = require("../config");

// Fuseau horaire dans lequel dayprime / hourprime / minuteprime sont interprétés
// (gère automatiquement le passage heure d'été / heure d'hiver)
const FUSEAU = "Europe/Paris";

// Salon dans lequel le message est envoyé
const getSalonId = () => config.DCC.Primes;

const JOURS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Retourne le jour (0 = dimanche), l'heure et la minute actuels dans le fuseau choisi
function maintenant() {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: FUSEAU,
        weekday: "short",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(new Date());

    const get = (type) => parts.find((p) => p.type === type).value;

    return {
        jour: JOURS[get("weekday")],
        heure: Number(get("hour")),
        minute: Number(get("minute")),
        date: `${get("year")}-${get("month")}-${get("day")}`,
    };
}

module.exports = (client) => {
    // Évite de lancer le planificateur deux fois (ex: événement ready déclenché plusieurs fois)
    if (client.primeSchedulerDemarre) return;
    client.primeSchedulerDemarre = true;

    // Vérification de la configuration
    if (!Number.isInteger(config.DCC.dayprime) || config.DCC.dayprime < 0 || config.DCC.dayprime > 6) {
        console.error(`[primeScheduler] dayprime invalide (${config.DCC.dayprime}) : utilise un nombre de 0 (dimanche) à 6 (samedi).`);
        return;
    }
    if (!config.DCC.messageprime) {
        console.error("[primeScheduler] config.DCC.messageprime est vide : planificateur non démarré.");
        return;
    }

    let dernierEnvoi = null; // date du dernier envoi, pour ne jamais envoyer deux fois le même jour

    const verifier = async () => {
        const { jour, heure, minute, date } = maintenant();

        if (jour !== config.DCC.dayprime || heure !== config.DCC.hourprime || minute !== config.DCC.minuteprime) return;
        if (dernierEnvoi === date) return;
        dernierEnvoi = date;

        const channel = client.channels.cache.get(getSalonId());
        if (!channel) {
            console.error(`[primeScheduler] Salon ${getSalonId()} introuvable : annonce programmée non envoyée.`);
            return;
        }

        // Rôles à mentionner : ceux de config.RolesEntreprise présents sur le serveur
        const roleIds = (Array.isArray(config.RolesEntreprise) ? config.RolesEntreprise : [])
            .filter((id) => id && channel.guild.roles.cache.has(id));

        const content = roleIds.length > 0
            ? `${config.DCC.messageprime}\n\n|| ${roleIds.map((id) => `<@&${id}>`).join(" ")} ||`
            : config.DCC.messageprime;

        try {
            await channel.send({ content, allowedMentions: { roles: roleIds } });
            console.log(`[primeScheduler] \x1B[33mAnnonce programmée envoyée\x1B[0m (${date} ${heure}h${String(minute).padStart(2, "0")}).`);
        } catch (err) {
            console.error("[primeScheduler] Échec de l'envoi de l'annonce programmée :", err.message);
        }
    };

    setInterval(verifier, 30 * 1000);
    verifier();

    console.log(`[primeScheduler] \x1B[33mAnnonce programmée activée\x1B[0m : jour ${config.DCC.dayprime}, ${config.DCC.hourprime}h${String(config.DCC.minuteprime).padStart(2, "0")} (${FUSEAU}).`);
};
