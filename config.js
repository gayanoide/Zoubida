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

    Roles: {
        nsfw : "1558261593924571167",
        ets2 : "1494270589051998258",
        ats : "1494270610707189910",
        rdr : "1494270563764670514",
        fivem : "1494270537680158780",

        amis : "1494270510471577683",
        vip : "1494356991710203987",

        Viva : "1496535040354684931",
    },

    Roles_Jerem: {
        Membre : "923195979744833538",
        Postulant : "924246788041490492",
    },

    Roles_Loulou: {
        Truckbook : "1520027643515375776",
        Pickup : "1520027684925604031",
        Entreprise_externe : "1520012876922748939",
        Visiteur : "1520012876922748939",
        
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
                    Emy: ["1494270439021609011"],
            //        Loulou: ["ID_ROLE"],
                },
                message: "🔴 **{chaine}** joue à {jeu} !",  // optionnel : {chaine} {jeu} {titre}
            },
            // {
            //     chaine: "autre_chaine",
            //     serveurs: { Alex: ["ID_ROLE"] },
            // },
        ],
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