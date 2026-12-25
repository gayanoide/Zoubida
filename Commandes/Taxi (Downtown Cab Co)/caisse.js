const config = require("../../config")
const { repondreLien } = require("../../Utils/lienTaxi")

module.exports = {
    name: "caisse",
    description: "Affiche le lien de la caisse.",
    permission: "Aucune",
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],

    async run(client, interaction) {
        await repondreLien(interaction, {
            titre: "💰 Caisse",
            description: "Voici le lien pour accéder à la caisse.",
            bouton: { label: "Ouvrir la caisse", url: "https://eyefind.business/job/taxi/register" },
        })
    }
}