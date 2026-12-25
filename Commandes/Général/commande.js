const Discord = require("discord.js");
const { MessageFlags } = require("discord.js");
const config = require("../../config");
const { logOwner, embedLog } = require("../../Utils/logger");

// ─── Couleur de chaque catégorie (nom du dossier) ────────────────────────────
// L'ordre de cette liste = l'ordre d'affichage dans /commande
const COULEURS = {
    "Owner":                   0xFF0000, // rouge vif
    "Admin":                   0xE74C3C, // rouge
    "Configuration":           0xE67E22, // orange
    "Général":                 0x9B59B6, // violet
    "Serveur de Emy":          0xFF69B4, // rose
    "Taxi (Downtown Cab Co)":  0xF1C40F, // jaune
    "Serveur de Alex":         0x3498DB, // bleu
    "Serveur de Loulou":       0xFFD700, // or
    // "Serveur a ajouté": 0xffffff, //couleur
};

// Couleurs de secours pour les catégories non listées ci-dessus
const PALETTE = [0x2ECC71, 0x9B59B6, 0x1ABC9C, 0xE91E63, 0x95A5A6];

function couleurCategorie(nom) {
    if (COULEURS[nom] !== undefined) return COULEURS[nom];

    // Même nom → toujours la même couleur
    let somme = 0;
    for (const car of nom) somme += car.charCodeAt(0);
    return PALETTE[somme % PALETTE.length];
}

// ─── Répond puis supprime le message après 5 secondes ────────────────────────
async function repondreEtEffacer(interaction, content, delai = 5000) {
    await interaction.editReply({ content }).catch(() => {});
    setTimeout(() => interaction.deleteReply().catch(() => {}), delai);
}

// La personne peut-elle voir/utiliser cette commande ?
function commandeVisible(interaction, cmd) {
    // Commande réservée à certains serveurs
    if (Array.isArray(cmd.guilds) && cmd.guilds.length > 0 && !cmd.guilds.includes(interaction.guild?.id)) {
        return false;
    }

    // Les commandes de la catégorie "Owner" sont réservées au propriétaire du bot
    if (cmd.category === "Owner") {
        return String(interaction.user.id) === String(config.Owner_ID);
    }

    // Les commandes de la catégorie "Taxi (Downtown Cab Co)" sont réservées au personne sur se serveur
    if (cmd.category === "Taxi (Downtown Cab Co)") {
        const allowedRoles = config.RolesEntreprise;
        return interaction.member.roles.cache.some(role =>
            allowedRoles.includes(role.id)
        );
    }

    // Les commandes de la catégorie "Serveur de Emy" sont réservées aux membres de ce serveur
    if (cmd.category === "Serveur de Emy") {
        return interaction.guildId === config.Server.Emy;
    }

    // Les commandes de la catégorie "Serveur de Loulou" sont réservées aux membres de ce serveur
    if (cmd.category === "Serveur de Loulou") {
        return interaction.guildId === config.Server.Loulou;
    }

    // Les commandes de la catégorie "Serveur de Alex" sont réservées aux membres de ce serveur
    if (cmd.category === "Serveur de Alex") {
        return interaction.guildId === config.Server.Alex;
    }

    // Commandes qui demandent une permission Discord
    if (cmd.permission && cmd.permission !== "Aucune") {
        return interaction.memberPermissions?.has(cmd.permission) ?? false;
    }

    return true;
}

// Découpe une liste de lignes en blocs de 4000 caractères max (limite d'une description d'embed)
function decouper(lignes) {
    const blocs = [];
    let courant = "";

    for (const ligne of lignes) {
        if ((courant + ligne).length > 4000) {
            blocs.push(courant.trim());
            courant = "";
        }
        courant += ligne;
    }

    if (courant.trim()) blocs.push(courant.trim());
    return blocs;
}

module.exports = {
    name: "commande",
    description: "Affiche la liste des commandes disponibles.",
    permission: "Aucune",
    dm: false,
    category: "Général",
    aliases: ["cmd"],

    async run(client, interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

        try {
            // ─── Classement par catégories ───────────────────────────────────
            const categories = {};

            client.commands.forEach(cmd => {
                if (!commandeVisible(interaction, cmd)) return;

                const categorie = cmd.category || "Sans catégorie";
                if (!categories[categorie]) categories[categorie] = [];
                categories[categorie].push(cmd);
            });

            // Ordre défini par COULEURS ; les catégories non listées passent à la fin
            const ordre = Object.keys(COULEURS);
            const rang = (nom) => {
                const i = ordre.indexOf(nom);
                return i === -1 ? ordre.length : i;
            };

            const noms = Object.keys(categories).sort((a, b) =>
                rang(a) - rang(b) || a.localeCompare(b)
            );

            if (noms.length === 0) {
                return repondreEtEffacer(interaction, "Aucune commande n'est disponible pour le moment.");
            }

            // ─── Un embed coloré par catégorie ───────────────────────────────
            const embeds = [];

            for (const nom of noms) {
                const lignes = categories[nom]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(cmd => `**/${cmd.name}** → *${cmd.description || "Aucune description"}*\n`);

                decouper(lignes).forEach((bloc, i) => {
                    embeds.push(
                        new Discord.EmbedBuilder()
                            .setColor(couleurCategorie(nom))
                            .setTitle(i === 0 ? `📦 ${nom}` : `📦 ${nom} (suite)`)
                            .setDescription(bloc)
                    );
                });
            }

            // Discord limite un message à 10 embeds
            const embedsEnvoyes = embeds.slice(0, 10);
            embedsEnvoyes[embedsEnvoyes.length - 1].setTimestamp();

            // ─── Envoi en MP ─────────────────────────────────────────────────
            try {
                await interaction.user.send({
                    content: "📚 **Liste des commandes disponibles**",
                    embeds: embedsEnvoyes
                });
                return repondreEtEffacer(interaction, "📬 Je t'ai envoyé la liste des commandes en message privé !");
            } catch {
                return repondreEtEffacer(interaction, "❌ Je ne peux pas t'envoyer de message privé. Vérifie que tes MP sont ouverts !");
            }

        } catch (err) {
            console.error("Erreur /commande :", err);

            await logOwner(client, embedLog("❌ /commande — erreur inattendue", "Red", [
                { name: "🏠 Serveur", value: interaction.guild ? `${interaction.guild.name}\n\`${interaction.guild.id}\`` : "Inconnu", inline: true },
                { name: "👤 Utilisateur", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: true },
                { name: "❗ Erreur", value: err.message, inline: false },
            ]));

            return repondreEtEffacer(interaction, "❌ Une erreur s'est produite lors de l'affichage des commandes.");
        }
    }
};