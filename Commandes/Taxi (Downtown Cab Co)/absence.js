const config = require("../../config")
const { repondreLien } = require("../../Utils/lienTaxi")

module.exports = {
    name: "absence",
    description: "Affiche le lien pour poser une absence.",
    permission: "Aucune",
    dm: false,
    category: "Taxi (Downtown Cab Co)",
    guilds: [config.Server.DCC],

    async run(client, interaction) {
        await repondreLien(interaction, {
            titre: "🗓️ Absence",
            description: `Merci de bien vouloir poser vos absences ci-dessous. Cela ne me pose aucun problème si vous n'êtes pas là durant quelques jours mais il faut le mentionner SVP.

Si vous ne posez pas d'absences et que vos quotas ne sont pas réalisés, je me réserve le droit de vous retirer vos grades.`,
            bouton: { label: "Poser une absence", url: "https://eyefind.business/job/taxi/settings/absences" },
        })
    }
}