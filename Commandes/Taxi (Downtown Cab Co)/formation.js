const config = require("../../config")
const { repondreLien } = require("../../Utils/lienTaxi")

module.exports = {
    name: "formation",
    description: "Affiche le livret de formation.",
    permission: "Aucune",
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],

    async run(client, interaction) {
        await repondreLien(interaction, {
            titre: "📖 Formation",
            description: "Retrouve le livret de formation avec le bouton ci-dessous.",
            image: "https://r2.fivemanage.com/Mi7X6Ewdex9XMu9u27111/Livretdeformationtaxi.png",
            bouton: { label: "Livret de formation", url: "https://www.canva.com/design/DAHZOez_BbQ/OUws5sxzsr8ASrm4h23HjQ/edit" },
        })
    }
}