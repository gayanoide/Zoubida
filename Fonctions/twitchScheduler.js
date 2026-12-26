/**
 * twitchScheduler.js
 * Surveille des chaînes Twitch :
 *  - envoie un MP quand l'une d'elles passe en live ;
 *  - modifie (ou supprime) ces MP quand le live se termine.
 *
 * Les MP sont envoyés uniquement aux membres qui ont l'un des rôles définis
 * dans config.Twitch.suivis, serveur par serveur.
 *
 * Identifiants Twitch (secure/secure.js) :
 *   twitch_client_id, twitch_client_secret
 *   (facultatif) twitch_url_token, twitch_url_streams
 *
 * Utilisation (dans Events/ready.js) :
 *   const demarrerTwitch = require("../Fonctions/twitchScheduler");
 *   demarrerTwitch(client);
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const config = require("../config");
const secure = require("../secure/secure");
const { logOwner, embedLog } = require("../Utils/logger");

// Adresses de l'API Twitch : lues dans secure.js (twitch_url_token / twitch_url_streams),
// avec les adresses officielles utilisées par défaut si elles n'y figurent pas
const URL_TOKEN = secure.twitch_url_token || "https://id.twitch.tv/oauth2/token";
const URL_STREAMS = secure.twitch_url_streams || "https://api.twitch.tv/helix/streams";

const COULEUR_LIVE = 0x9146FF;
const COULEUR_FIN = 0x747F8D;

const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ─── Requête SQL en Promise (paquet "mysql") ─────────────────────────────────
function requete(client, sql, params = []) {
    return new Promise((resolve, reject) => {
        client.db.query(sql, params, (err, result) => (err ? reject(err) : resolve(result)));
    });
}

// ─── Authentification Twitch (token d'application, mis en cache) ─────────────
let token = null;
let tokenExpire = 0;

async function obtenirToken(forcer = false) {
    if (!forcer && token && Date.now() < tokenExpire) return token;

    const res = await fetch(URL_TOKEN, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: secure.twitch_client_id,
            client_secret: secure.twitch_client_secret,
            grant_type: "client_credentials",
        }),
    });

    if (!res.ok) throw new Error(`Authentification Twitch refusée (HTTP ${res.status})`);

    const data = await res.json();
    token = data.access_token;
    tokenExpire = Date.now() + (data.expires_in - 300) * 1000; // marge de 5 minutes
    return token;
}

async function appelTwitch(url, essai = 0) {
    const jeton = await obtenirToken();
    const res = await fetch(url, {
        headers: {
            "Client-Id": secure.twitch_client_id,
            Authorization: `Bearer ${jeton}`,
        },
    });

    // Token expiré ou révoqué : on en redemande un et on réessaie une fois
    if (res.status === 401 && essai === 0) {
        await obtenirToken(true);
        return appelTwitch(url, 1);
    }

    if (!res.ok) throw new Error(`API Twitch : HTTP ${res.status}`);
    return res.json();
}

// Retourne une Map login → stream, uniquement pour les chaînes actuellement en live
async function streamsEnLigne(logins) {
    const enLigne = new Map();

    for (let i = 0; i < logins.length; i += 100) { // 100 chaînes max par requête
        const params = new URLSearchParams();
        logins.slice(i, i + 100).forEach((login) => params.append("user_login", login));

        const data = await appelTwitch(`${URL_STREAMS}?${params}`);
        for (const stream of data.data ?? []) {
            if (stream.type === "live") enLigne.set(stream.user_login.toLowerCase(), stream);
        }
    }

    return enLigne;
}

// ─── Lecture de config.Twitch.suivis (fusionne les chaînes en doublon) ───────
function lireSuivis() {
    const suivis = new Map(); // login → { chaine, message, messageFin, cibles: [{ serveur, roles }] }

    for (const suivi of config.Twitch?.suivis ?? []) {
        const login = String(suivi.chaine ?? "").trim().toLowerCase();
        if (!login) continue;

        if (!suivis.has(login)) {
            suivis.set(login, { chaine: login, message: suivi.message, messageFin: suivi.messageFin, cibles: [] });
        }
        const entree = suivis.get(login);
        if (suivi.message) entree.message = suivi.message;
        if (suivi.messageFin) entree.messageFin = suivi.messageFin;

        for (const [serveur, roles] of Object.entries(suivi.serveurs ?? {})) {
            // .flat(Infinity) accepte aussi des listes imbriquées, ex : DCC: [Live.Lola] où Live.Lola est lui-même une liste
            entree.cibles.push({ serveur, roles: [roles].flat(Infinity).filter(Boolean).map(String) });
        }
    }

    return suivis;
}

// ─── Liste des membres à prévenir (sans doublon, sans bot) ───────────────────
async function trouverDestinataires(client, cibles) {
    const ids = new Set();

    for (const { serveur, roles } of cibles) {
        const guildId = config.Server?.[serveur];
        const guild = guildId ? client.guilds.cache.get(guildId) : null;

        if (!guild) {
            console.warn(`[twitch] Serveur "${serveur}" introuvable (config.Server ou bot absent) : ignoré.`);
            continue;
        }

        // Charge tous les membres pour connaître ceux qui ont le rôle
        try {
            await guild.members.fetch();
        } catch (err) {
            console.warn(`[twitch] Impossible de charger les membres de ${guild.name} (cache utilisé) :`, err.message);
        }

        for (const roleId of roles) {
            const role = guild.roles.cache.get(roleId);
            if (!role) {
                console.warn(`[twitch] Rôle ${roleId} introuvable sur ${guild.name} : ignoré.`);
                continue;
            }
            for (const membre of role.members.values()) {
                if (!membre.user.bot) ids.add(membre.id);
            }
        }
    }

    return [...ids];
}

// ─── Durée lisible : "2 h 13 min", "45 min" ──────────────────────────────────
function formaterDuree(ms) {
    const minutes = Math.max(Math.round(ms / 60000), 0);
    if (minutes < 1) return "moins d'une minute";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

// ─── Message de live (envoyé en MP) ──────────────────────────────────────────
function construireMessage(stream, modele) {
    const url = `https://www.twitch.tv/${stream.user_login}`;
    const variables = {
        chaine: stream.user_name,
        jeu: stream.game_name || "Jeu non précisé",
        titre: stream.title || "Sans titre",
    };

    // Texte au-dessus de l'embed : uniquement si "message" est défini dans config.js
    const content = modele
        ? modele.replace(/\{(\w+)\}/g, (brut, cle) => variables[cle] ?? brut).slice(0, 2000)
        : "";

    const miniature = String(stream.thumbnail_url || "")
        .replace("{width}", "1280")
        .replace("{height}", "720");

    const embed = new EmbedBuilder()
        .setColor(COULEUR_LIVE)
        .setAuthor({ name: `${stream.user_name} est en live sur Twitch` })
        .setTitle(variables.titre.slice(0, 256))
        .setURL(url)
        .addFields(
            { name: "🎮 Jeu", value: variables.jeu.slice(0, 1024), inline: true },
            { name: "👀 Spectateurs", value: String(stream.viewer_count ?? 0), inline: true }
        )
        .setTimestamp(stream.started_at ? new Date(stream.started_at) : new Date());

    if (miniature) embed.setImage(`${miniature}?t=${Date.now()}`); // évite l'image en cache

    const boutons = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel("Regarder le live")
            .setURL(url)
    );

    return {
        ...(content && { content }),
        embeds: [embed],
        components: [boutons],
        allowedMentions: { parse: [] },
    };
}

// ─── Message de fin de live (remplace le MP de live) ─────────────────────────
// "infos" = ce qui a été mémorisé pendant le live : { nom, login, titre, jeu, debut, pic }
function construireMessageFin(infos, modele) {
    const duree = infos.debut ? formaterDuree(Date.now() - new Date(infos.debut).getTime()) : "—";

    const variables = {
        chaine: infos.nom || infos.login,
        jeu: infos.jeu || "Jeu non précisé",
        titre: infos.titre || "Sans titre",
        duree,
    };

    // Texte au-dessus de l'embed : uniquement si "messageFin" est défini dans config.js
    // (sinon "" : cela efface le texte éventuel du message de live)
    const content = modele
        ? modele.replace(/\{(\w+)\}/g, (brut, cle) => variables[cle] ?? brut).slice(0, 2000)
        : "";

    const embed = new EmbedBuilder()
        .setColor(COULEUR_FIN)
        .setAuthor({ name: `${variables.chaine} était en live sur Twitch` })
        .setTitle(variables.titre.slice(0, 256))
        .addFields(
            { name: "🎮 Jeu", value: variables.jeu.slice(0, 1024), inline: true },
            { name: "⏱️ Durée", value: duree, inline: true },
            { name: "👀 Pic de spectateurs", value: String(infos.pic ?? 0), inline: true }
        )
        .setFooter({ text: "Live terminé" })
        .setTimestamp();

    // components: [] retire le bouton du message de live
    return { content, embeds: [embed], components: [], allowedMentions: { parse: [] } };
}

// ─── Envoi des MP (un par un, avec une pause pour éviter les limites Discord)
// Chaque MP envoyé est mémorisé en base : on pourra le modifier à la fin du live.
async function notifier(client, suivi, stream) {
    const ids = await trouverDestinataires(client, suivi.cibles);
    const message = construireMessage(stream, suivi.message);
    const delai = Math.max(Number(config.Twitch?.delaiMP) || 1500, 500);

    let envoyes = 0;
    let echecs = 0;

    for (const id of ids) {
        try {
            const user = await client.users.fetch(id);
            const mp = await user.send(message);
            envoyes++;

            await requete(
                client,
                "INSERT INTO twitch_mp (chaine, stream_id, user_id, message_id) VALUES (?, ?, ?, ?)",
                [suivi.chaine, stream.id, id, mp.id]
            ).catch((err) => console.error("[twitch] MP non mémorisé :", err.message));
        } catch {
            echecs++; // MP fermés, utilisateur introuvable…
        }
        await attendre(delai);
    }

    console.log(`[twitch] \x1B[33m${stream.user_name} en live\x1B[0m : ${envoyes} MP envoyé(s), ${echecs} échec(s).`);

    await logOwner(client, embedLog("🟣 Live Twitch notifié", COULEUR_LIVE, [
        { name: "📺 Chaîne", value: `[${stream.user_name}](https://www.twitch.tv/${stream.user_login})`, inline: true },
        { name: "🎮 Jeu", value: stream.game_name || "—", inline: true },
        { name: "📨 MP envoyés", value: String(envoyes), inline: true },
        { name: "❌ Échecs (MP fermés…)", value: String(echecs), inline: true },
    ]));
}

// ─── Fin de live : modifie (ou supprime) les MP envoyés pendant ce live ──────
async function traiterFinDeLive(client, suivi, etat) {
    const lignes = await requete(
        client,
        "SELECT * FROM twitch_mp WHERE chaine = ? AND stream_id = ?",
        [suivi.chaine, etat.streamId]
    );

    if (lignes.length === 0) return;

    const action = config.Twitch?.finLive === "supprimer" ? "supprimer" : "modifier";
    const contenu = construireMessageFin({ login: suivi.chaine, ...etat.infos }, suivi.messageFin);
    const delai = Math.max(Number(config.Twitch?.delaiMP) || 1500, 500) / 3;

    let reussis = 0;
    let echecs = 0;

    for (const ligne of lignes) {
        try {
            const user = await client.users.fetch(ligne.user_id);
            const salonMP = await user.createDM();
            const message = await salonMP.messages.fetch(ligne.message_id);

            if (action === "supprimer") await message.delete();
            else await message.edit(contenu);

            reussis++;
        } catch {
            echecs++; // message supprimé par la personne, MP fermés…
        }
        await attendre(delai);
    }

    await requete(client, "DELETE FROM twitch_mp WHERE chaine = ? AND stream_id = ?", [suivi.chaine, etat.streamId]);

    const nom = etat.infos.nom || suivi.chaine;
    console.log(`[twitch] \x1B[33m${nom} a terminé son live\x1B[0m : ${reussis} MP ${action === "supprimer" ? "supprimé(s)" : "modifié(s)"}, ${echecs} échec(s).`);

    await logOwner(client, embedLog("⚫ Live Twitch terminé", COULEUR_FIN, [
        { name: "📺 Chaîne", value: `[${nom}](https://www.twitch.tv/${suivi.chaine})`, inline: true },
        { name: "⏱️ Durée", value: etat.infos.debut ? formaterDuree(Date.now() - new Date(etat.infos.debut).getTime()) : "—", inline: true },
        { name: action === "supprimer" ? "🗑️ MP supprimés" : "✏️ MP modifiés", value: String(reussis), inline: true },
        { name: "❌ Échecs", value: String(echecs), inline: true },
    ]));
}

// ─── Table "twitch_live" : une ligne par chaîne (dernier live connu) ─────────
async function preparerTables(client) {
    await requete(client, `CREATE TABLE IF NOT EXISTS twitch_live (
        chaine VARCHAR(100) NOT NULL,
        stream_id VARCHAR(100) NOT NULL,
        PRIMARY KEY (chaine)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

    // Colonnes ajoutées après la première version (mise à jour automatique d'une table existante)
    const colonnes = (await requete(client, "SHOW COLUMNS FROM twitch_live")).map((c) => c.Field);
    if (!colonnes.includes("infos")) await requete(client, "ALTER TABLE twitch_live ADD COLUMN infos TEXT DEFAULT NULL");
    if (!colonnes.includes("termine")) await requete(client, "ALTER TABLE twitch_live ADD COLUMN termine TINYINT(1) NOT NULL DEFAULT 0");

    // MP envoyés pendant un live (pour pouvoir les modifier à la fin)
    await requete(client, `CREATE TABLE IF NOT EXISTS twitch_mp (
        id INT(11) NOT NULL AUTO_INCREMENT,
        chaine VARCHAR(100) NOT NULL,
        stream_id VARCHAR(100) NOT NULL,
        user_id VARCHAR(100) NOT NULL,
        message_id VARCHAR(100) NOT NULL,
        PRIMARY KEY (id),
        KEY chaine_stream (chaine, stream_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
}

module.exports = async (client) => {
    // Évite de lancer le planificateur deux fois (ex: événement ready déclenché plusieurs fois)
    if (client.twitchSchedulerDemarre) return;
    client.twitchSchedulerDemarre = true;

    // ─── Vérification de la configuration ────────────────────────────────────
    if (!secure.twitch_client_id || !secure.twitch_client_secret) {
        console.error("[twitch] twitch_client_id / twitch_client_secret manquants dans secure.js : suivi Twitch non démarré.");
        return;
    }

    const suivis = lireSuivis();
    if (suivis.size === 0) {
        console.log("[twitch] Aucune chaîne dans config.Twitch.suivis : suivi Twitch non démarré.");
        return;
    }

    // ─── Chargement de l'état (survit aux redémarrages) ──────────────────────
    // etats : login → { streamId, termine, infos, absences }
    const etats = new Map();
    try {
        await preparerTables(client);

        for (const ligne of await requete(client, "SELECT * FROM twitch_live")) {
            let infos = {};
            try { infos = JSON.parse(ligne.infos || "{}"); } catch { /* infos illisibles : on repart de zéro */ }
            etats.set(ligne.chaine, { streamId: ligne.stream_id, termine: ligne.termine === 1, infos, absences: 0 });
        }
    } catch (err) {
        console.error("[twitch] Erreur base de données, suivi Twitch non démarré :", err.message);
        return;
    }

    const sauvegarder = (login, etat) => requete(
        client,
        `INSERT INTO twitch_live (chaine, stream_id, infos, termine) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE stream_id = VALUES(stream_id), infos = VALUES(infos), termine = VALUES(termine)`,
        [login, etat.streamId, JSON.stringify(etat.infos), etat.termine ? 1 : 0]
    );

    // Un live est considéré comme fini après N vérifications consécutives hors ligne
    // (évite de "terminer" un live pour une coupure de connexion de quelques secondes)
    const confirmations = Math.max(Number(config.Twitch?.confirmationFin) || 3, 1);

    const terminer = async (login, suivi, etat) => {
        etat.termine = true;
        await sauvegarder(login, etat);
        await traiterFinDeLive(client, suivi, etat);
    };

    // Messages restés en attente (ex : redémarrage du bot en plein traitement de fin de live)
    for (const [login, etat] of etats) {
        const suivi = suivis.get(login);
        if (suivi && etat.termine) {
            traiterFinDeLive(client, suivi, etat).catch((err) => console.error("[twitch] Fin de live :", err.message));
        }
    }

    // ─── Vérification périodique ─────────────────────────────────────────────
    let enCours = false; // empêche deux vérifications de se chevaucher

    const verifier = async () => {
        if (enCours) return;
        enCours = true;

        try {
            const enLigne = await streamsEnLigne([...suivis.keys()]);

            for (const [login, suivi] of suivis) {
                const stream = enLigne.get(login);
                let etat = etats.get(login);

                // ─── Hors ligne : fin de live si c'était confirmé N fois ─────
                if (!stream) {
                    if (etat && !etat.termine) {
                        etat.absences++;
                        if (etat.absences >= confirmations) await terminer(login, suivi, etat);
                    }
                    continue;
                }

                // ─── Même live que celui déjà notifié : mise à jour des infos ─
                if (etat && etat.streamId === stream.id) {
                    etat.absences = 0;
                    if (etat.termine) continue; // live déjà marqué comme fini : on ne le renotifie pas

                    const infos = {
                        ...etat.infos,
                        nom: stream.user_name,
                        login,
                        debut: etat.infos.debut ?? stream.started_at,
                        titre: stream.title,
                        jeu: stream.game_name,
                        pic: Math.max(etat.infos.pic ?? 0, stream.viewer_count ?? 0),
                    };
                    if (JSON.stringify(infos) !== JSON.stringify(etat.infos)) {
                        etat.infos = infos;
                        await sauvegarder(login, etat);
                    }
                    continue;
                }

                // ─── Nouveau live ────────────────────────────────────────────
                // Un ancien live pas encore terminé (jamais vu hors ligne) est clôturé d'abord
                if (etat && !etat.termine) await terminer(login, suivi, etat);

                etat = {
                    streamId: stream.id,
                    termine: false,
                    absences: 0,
                    infos: {
                        nom: stream.user_name,
                        login,
                        titre: stream.title,
                        jeu: stream.game_name,
                        debut: stream.started_at,
                        pic: stream.viewer_count ?? 0,
                    },
                };
                etats.set(login, etat);

                // On mémorise AVANT d'envoyer : jamais de double notification, même en cas de plantage
                await sauvegarder(login, etat);
                await notifier(client, suivi, stream);
            }
        } catch (err) {
            console.error("[twitch] Erreur pendant la vérification :", err.message);
        } finally {
            enCours = false;
        }
    };

    const secondes = Math.max(Number(config.Twitch?.intervalle) || 60, 30);
    setInterval(verifier, secondes * 1000);
    verifier();

    console.log(`[twitch] \x1B[33mSuivi Twitch activé\x1B[0m : ${suivis.size} chaîne(s), vérification toutes les ${secondes}s.`);
};