const Roles_DCC = {
    Citoyen: "1290704942339981365",
    Vip: "1502118433695858718",
    Stagiaire: "1498211965473128509",
    Chauffeur: "1498383145848930397",
    Confirmer: "1498383341098111146",
    Resp: "1498365552945795303",
    Formateur: "1511096253164027955",
    Copatron: "1568791016406913024",
    Patron: "784935793805361153",
};

const Live = {
    Emy: "1586309385817161898",
    Jerem: "923195979744833538",
    //Loulou: "1574372132341682217",
    Lola: [
        Roles_DCC.Stagiaire,
        Roles_DCC.Chauffeur,
        Roles_DCC.Confirmer,
        Roles_DCC.Formateur,
        Roles_DCC.Resp,
        Roles_DCC.Copatron,
        Roles_DCC.Patron,
    ],
};

module.exports = {

    Owner_ID: "999722735854952468", // pas touche p'tit con
    General : "1492941988423536666",

    LoggerID: {
        Emy: "999722735854952468",
        Emy2: "1435432235242098801",
        Jerem: "903598555233681468",

    },

    Server: {
        Emy : "1492941987601449160",
        DCC : "784935734741434378",
        Alex : "922909820036739112",
        Loulou : "1520011412695679146",
        //ajout : "000000000000",
    },
    
    // Réactions automatiques : { serveur: { "ID_SALON": ["emoji", ...] } }
    Reactions: {
        DCC: {
            "1498120312062218281": [":YellowCheck:", ":DowntownCabCo:", ":Taxis:", ":taxi1:", "❤️"],
            // "AUTRE_SALON": ["👍", "❤️"],
        },
    },

    
    Live,
    Roles: {
        nsfw : "1558261593924571167",
        ets2 : "1494270589051998258",
        ats : "1494270610707189910",
        rdr : "1494270563764670514",
        fivem : "1494270537680158780",
        liveRoles : "1586309385817161898",
        live : Live.Emy,

        amis : "1494270510471577683",
        vip : "1494356991710203987",

        Viva : "1496535040354684931",
    },

    Roles_Jerem: {
        Membre : "923195979744833538",
        Postulant : "924246788041490492",
        live : Live.Jerem,
    },

    Roles_Loulou: {
        Truckbook : "1520027643515375776",
        Pickup : "1520027684925604031",
        Entreprise_externe : "1520012876922748939",
        Visiteur : "1520012876922748939",
        //live : Live.Loulou,        
    },

    // Roles DCC
    Roles_DCC,
    RolesEntreprise: [
        Roles_DCC.Stagiaire,
        Roles_DCC.Chauffeur,
        Roles_DCC.Confirmer,
        Roles_DCC.Formateur,
        Roles_DCC.Resp,
        Roles_DCC.Copatron,
        Roles_DCC.Patron,
    ],

    // Salons et paramètres DCC
    DCC : {
        Patron: "1500123294714826903",
        General: "1236729215752212540",
        Annonce: "1498198084776362006",
        Primes: "1499343843114483843",
        Aeroport: "1236727772181954693",
        Logs: "1459537236990230632",
        // changement de annonce programmée
        dayprime: 0, // 1 = lundi, 2 = mardi, 3 = mercredi, 4 = jeudi, 5 = vendredi, 6 = samedi, 0 = dimanche
        hourprime: 18, // heure de l'annonce
        minuteprime: 00, // minute
        messageprime: "🎉 **Bonne nouvelle !** 🎉\n\nLes primes sont maintenant disponibles ! 💰\n\nBonne fin de week-end à tous !\n\nUne permanence sera faite rapidement !",
        //messageprime: " ceci est un test",
        live : [Live.Lola],      
    },

    // ─── Suivi Twitch (MP quand une chaîne passe en live) ────────────────────
    // Les identifiants Twitch (client_id / client_secret) sont dans secure/secure.js
    Twitch: {
        intervalle: 60, // secondes entre deux vérifications (minimum 30)
        delaiMP: 1500,  // millisecondes entre deux MP (évite les limites Discord)

        // Une entrée par chaîne Twitch. Pour chaque chaîne : les serveurs (clés de
        // config.Server) et, pour chacun, la liste des rôles qui recevront le MP.
        // Un membre qui a plusieurs rôles ou qui est sur plusieurs serveurs ne reçoit qu'un seul MP.
        suivis: [
            {
                chaine: "emy_stream",                    // pseudo dans l'URL twitch.tv/pseudo
                serveurs: {
                    Emy: [Live.Emy],
            //        Loulou: ["ID_ROLE"],
                },
            //    message: "🔴 **{chaine}** joue à {jeu} !",  // optionnel : {chaine} {jeu} {titre}
            },
            {
                chaine: "blondielight_tv",                    // pseudo dans l'URL twitch.tv/pseudo
                serveurs: {
                    DCC: [Live.Lola],
                },
            },
            {
                chaine: "jeremdu17000",
                serveurs: { 
                    Alex: [Live.Jerem],
                    Emy: [Live.Emy],
                },
            },
        ],
    },

    // ─── Tickets ─────────────────────────────────────────────────────────────
    // La configuration par serveur (catégorie, rôles staff, salons) se fait avec /setticket (base de données).
    // Les textes ci-dessous sont modifiables ici : le message d'ouverture et le message d'accueil
    // des tickets déjà ouverts sont mis à jour automatiquement au prochain redémarrage du bot.
    Ticket: {
        // Message d'ouverture (avec le bouton) posté dans le salon choisi avec /setticket
        // Variable : {serveur}
        panel: {
            titre: "🎫 Support",
            description: "Une question, un souci, une demande ?\n\nClique sur le bouton ci-dessous pour ouvrir un ticket privé avec l'équipe de **{serveur}**.",
            couleur: "Blue",          // nom de couleur Discord ("Blue", "Red"…) ou code hexadécimal "#5865F2"
            bouton: "Ouvrir un ticket",
            emoji: "🎫",
            image: "",                // lien d'une grande image (facultatif)
            miniature: "",            // lien d'une petite image (facultatif)
            footer: "",               // petit texte en bas (facultatif)
        },

        // Message affiché dans chaque ticket
        // Variables : {user} (mention)  {pseudo}  {numero}  {serveur}
        accueil: {
            titre: "Ticket #{numero}",
            description: "Bonjour {user} 👋\n\nMerci d'avoir contacté l'équipe de **{serveur}**.\nExplique ta demande le plus précisément possible : un membre du staff te répondra dès que possible.\n\nPour fermer ce ticket, clique sur le bouton ci-dessous.",
            couleur: "Green",
            bouton: "Fermer le ticket",
            emoji: "🔒",
            footer: "",
        },

        nomSalon: "ticket-{numero}",   // nom des salons créés ({numero} {pseudo})
        maxParMembre: 1,               // tickets ouverts en même temps par membre
        mentionnerStaff: true,         // mentionne les rôles staff à l'ouverture
        createurPeutFermer: true,      // le créateur du ticket peut le fermer
        mpTranscript: true,            // envoie le transcript en MP au créateur à la fermeture
        delaiSuppression: 5,           // secondes avant la suppression du salon après la fermeture
    },

    Banner : "https://i.goopics.net/oi3xqc.png",
    Logo : "https://i.goopics.net/ns3dcf.png",

    ticket_categorie: "792846336625213450",
    ticket_roles: "784935793805361153",

    // Viva Trucking
    division: {
        fruit : "https://i.goopics.net/ra19dk.png",
        fuel : "https://i.goopics.net/ldk3ia.png",
        farming : "https://i.goopics.net/p7bl6q.png",
        bio : "https://i.goopics.net/n5s719.png",
    },

    Logs : "1494273744036958398",

};