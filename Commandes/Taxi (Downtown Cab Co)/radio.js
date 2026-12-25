const config = require("../../config")
const { repondreLien } = require("../../Utils/lienTaxi")

module.exports = {
    name: "radio",
    description: "Comment untilisé la radio.",
    permission: "Aucune",
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],

    async run(client, interaction) {
        await repondreLien(interaction, {
            titre: "📖 Usage de la radio",
            description: `Fréquence à utiliser exclusivement. C'est une fréquence privée destinée à notre entreprise, personne ne peut la trouver.
            Vous avez juste à faire défiler les fréquences sur votre radio pour tomber sur la 80000.
            
            voici les touches par defaut, vous pouvez les modifier dans les parametres`,
            image: "https://r2.fivemanage.com/Mi7X6Ewdex9XMu9u27111/image(1).png",
            //bouton: { label: "Livret de formation", url: "https://www.canva.com/design/DAHZOez_BbQ/OUws5sxzsr8ASrm4h23HjQ/edit" },
        })
    }
}