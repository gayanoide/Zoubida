/**
 * ticket.js
 * Système de tickets : ouverture, fermeture, transcript, synchronisation au démarrage.
 *
 * - Configuration par serveur : table "ticket_config" (commande /setticket)
 * - Tickets : table "tickets"
 * - Textes (panneau d'ouverture, message d'accueil, boutons…) : config.Ticket dans config.js
 *
 * Les boutons sont identifiés par leur customId (et non par un collector) :
 * ils continuent donc de fonctionner après un redémarrage du bot.
 *
 * Utilisation :
 *   Events/interactionCreate.js → gererTicket(client, interaction)
 *   Events/ready.js             → synchroniserTickets(client)
 */

const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    EmbedBuilder,
    MessageFlags,
    ModalBuilder,
    PermissionFlagsBits,
    TextInputBuilder,
    TextInputStyle,
} = require("discord.js");
const { createTranscript } = require("discord-html-transcripts");
const config = require("../config");

const ID_OUVRIR = "ticket_ouvrir";
const ID_FERMER = "ticket_fermer";
const ID_MODAL_FERMER = "ticket_fermer_modal";
const ID_RAISON = "raison";

// Valeurs utilisées si une clé manque dans config.Ticket
const DEFAUT = {
    panel: {
        titre: "🎫 Support",
        description: "Clique sur le bouton ci-dessous pour ouvrir un ticket.",
        couleur: "Blue",
        bouton: "Ouvrir un ticket",
        emoji: "🎫",
    },
    accueil: {
        titre: "Ticket #{numero}",
        description: "Bonjour {user} ! Un membre du staff va te répondre.",
        couleur: "Green",
        bouton: "Fermer le ticket",
        emoji: "🔒",
    },
};

const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ─── Requête SQL en Promise (paquet "mysql") ─────────────────────────────────
function requete(client, sql, params = []) {
    return new Promise((resolve, reject) => {
        client.db.query(sql, params, (err, result) => (err ? reject(err) : resolve(result)));
    });
}

// Réglage de config.Ticket (panel / accueil) complété par les valeurs par défaut
const reglage = (cle) => ({ ...DEFAUT[cle], ...(config.Ticket?.[cle] ?? {}) });

// Remplace {variable} par sa valeur
function remplacer(texte, variables) {
    return String(texte ?? "").replace(/\{(\w+)\}/g, (brut, cle) => variables[cle] ?? brut);
}

// ─── Lecture en base ─────────────────────────────────────────────────────────
async function getConfig(client, guildId) {
    const lignes = await requete(client, "SELECT * FROM ticket_config WHERE guildID = ?", [guildId]);
    return lignes[0] ?? null;
}

async function getTicketOuvert(client, channelId) {
    const lignes = await requete(client, "SELECT * FROM tickets WHERE channelID = ? AND statut = 'ouvert'", [channelId]);
    return lignes[0] ?? null;
}

// Rôles staff enregistrés (stockés séparés par des virgules)
function rolesStaff(row) {
    return String(row?.staffRoles ?? "").split(",").map((id) => id.trim()).filter(Boolean);
}

// ─── Construction des messages (textes pris dans config.Ticket) ──────────────
function appliquerCouleur(embed, couleur, parDefaut) {
    try {
        embed.setColor(couleur ?? parDefaut);
    } catch {
        embed.setColor(parDefaut);
    }
}

function creerBouton(id, style, libelle, emoji) {
    const bouton = new ButtonBuilder().setCustomId(id).setStyle(style).setLabel(String(libelle).slice(0, 80));
    if (emoji) {
        try { bouton.setEmoji(emoji); } catch { /* emoji invalide : bouton sans emoji */ }
    }
    return bouton;
}

// Message posté dans le salon choisi avec /setticket (bouton d'ouverture)
function construirePanneau(guild) {
    const p = reglage("panel");
    const variables = { serveur: guild.name };

    const embed = new EmbedBuilder().setDescription(remplacer(p.description, variables).slice(0, 4096) || "\u200b");
    if (p.titre) embed.setTitle(remplacer(p.titre, variables).slice(0, 256));
    if (p.image) embed.setImage(p.image);
    if (p.miniature) embed.setThumbnail(p.miniature);
    if (p.footer) embed.setFooter({ text: remplacer(p.footer, variables).slice(0, 2048) });
    appliquerCouleur(embed, p.couleur, DEFAUT.panel.couleur);

    return {
        embeds: [embed],
        components: [
            new ActionRowBuilder().addComponents(creerBouton(ID_OUVRIR, ButtonStyle.Primary, p.bouton, p.emoji)),
        ],
    };
}

// Message affiché à l'intérieur de chaque ticket
function construireAccueil(guild, userId, pseudo, numero) {
    const a = reglage("accueil");
    const variables = {
        user: `<@${userId}>`,
        pseudo,
        numero: String(numero).padStart(4, "0"),
        serveur: guild.name,
    };

    const embed = new EmbedBuilder().setDescription(remplacer(a.description, variables).slice(0, 4096) || "\u200b");
    if (a.titre) embed.setTitle(remplacer(a.titre, variables).slice(0, 256));
    if (a.footer) embed.setFooter({ text: remplacer(a.footer, variables).slice(0, 2048) });
    appliquerCouleur(embed, a.couleur, DEFAUT.accueil.couleur);

    return {
        embeds: [embed],
        components: [
            new ActionRowBuilder().addComponents(creerBouton(ID_FERMER, ButtonStyle.Danger, a.bouton, a.emoji)),
        ],
    };
}

// ─── Réponse éphémère (que l'interaction ait déjà été différée ou non) ───────
async function repondre(interaction, content) {
    if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } }).catch(() => {});
}

// ─── Publication / mise à jour du message d'ouverture ────────────────────────
// Modifie le message existant (retrouvé grâce à son ID en base) ou en poste un nouveau.
async function publierPanneau(client, guild, row) {
    const salon = guild.channels.cache.get(row.panelChannelID)
        ?? await guild.channels.fetch(row.panelChannelID).catch(() => null);

    if (!salon || !salon.isTextBased()) throw new Error("salon du message d'ouverture introuvable");

    const contenu = construirePanneau(guild);

    if (row.panelMessageID) {
        const message = await salon.messages.fetch(row.panelMessageID).catch(() => null);
        if (message && message.author.id === client.user.id) {
            await message.edit(contenu);
            return { action: "mis à jour", messageId: message.id };
        }
    }

    const message = await salon.send(contenu);
    await requete(client, "UPDATE ticket_config SET panelMessageID = ? WHERE guildID = ?", [message.id, guild.id]);
    return { action: "publié", messageId: message.id };
}

// ─── Ouverture d'un ticket ───────────────────────────────────────────────────
const ouverturesEnCours = new Set(); // évite deux tickets si on clique deux fois très vite

async function ouvrirTicket(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

    const guild = interaction.guild;
    const membre = interaction.member;
    const cle = `${guild.id}:${membre.id}`;

    if (ouverturesEnCours.has(cle)) return repondre(interaction, "⏳ Ton ticket est déjà en cours de création.");
    ouverturesEnCours.add(cle);

    let salon = null;

    try {
        const row = await getConfig(client, guild.id);
        if (!row) return repondre(interaction, "❌ Le système de tickets n'est pas configuré sur ce serveur.");

        const categorie = guild.channels.cache.get(row.categoryID);
        if (!categorie || categorie.type !== ChannelType.GuildCategory) {
            return repondre(interaction, "❌ La catégorie des tickets est introuvable. Préviens un administrateur (`/setticket`).");
        }

        // ─── Limite de tickets ouverts par membre ───────────────────────────
        const ouverts = await requete(
            client,
            "SELECT * FROM tickets WHERE guildID = ? AND userID = ? AND statut = 'ouvert'",
            [guild.id, membre.id]
        );

        const vivants = [];
        for (const t of ouverts) {
            if (guild.channels.cache.has(t.channelID)) {
                vivants.push(t);
            } else {
                // Salon supprimé à la main : on referme le ticket en base
                await requete(
                    client,
                    "UPDATE tickets SET statut = 'ferme', fermeLe = NOW(), raison = ?, supprime = 1 WHERE id = ?",
                    ["Salon supprimé", t.id]
                );
            }
        }

        const max = Math.max(Number(config.Ticket?.maxParMembre) || 1, 1);
        if (vivants.length >= max) {
            return repondre(interaction, `❌ Tu as déjà un ticket ouvert : <#${vivants[0].channelID}>`);
        }

        // ─── Numéro du ticket (compteur par serveur) ────────────────────────
        const maj = await requete(
            client,
            "UPDATE ticket_config SET compteur = LAST_INSERT_ID(compteur + 1) WHERE guildID = ?",
            [guild.id]
        );
        const numero = maj.insertId;

        // ─── Permissions du salon ───────────────────────────────────────────
        const roles = rolesStaff(row).filter((id) => guild.roles.cache.has(id));

        const droitsMembre = [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks,
        ];

        const permissions = [
            { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: membre.id, allow: droitsMembre },
            { id: client.user.id, allow: [...droitsMembre, PermissionFlagsBits.ManageChannels] },
            ...roles.map((id) => ({ id, allow: droitsMembre })),
        ];

        // ─── Création du salon ──────────────────────────────────────────────
        const pseudo = membre.user.username.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "membre";
        const nom = remplacer(config.Ticket?.nomSalon ?? "ticket-{numero}", {
            numero: String(numero).padStart(4, "0"),
            pseudo,
        }).toLowerCase().slice(0, 100);

        try {
            salon = await guild.channels.create({
                name: nom,
                type: ChannelType.GuildText,
                parent: categorie.id,
                topic: `Ticket n°${numero} de ${membre.user.username} (${membre.id})`,
                permissionOverwrites: permissions,
                reason: `Ticket ouvert par ${membre.user.username}`,
            });
        } catch (err) {
            console.error("[tickets] Création du salon impossible :", err.message);
            return repondre(interaction, "❌ Impossible de créer le ticket (catégorie pleine ou permissions manquantes pour le bot).");
        }

        await requete(
            client,
            "INSERT INTO tickets (guildID, channelID, userID, numero) VALUES (?, ?, ?, ?)",
            [guild.id, salon.id, membre.id, numero]
        );

        // ─── Message d'accueil ──────────────────────────────────────────────
        const mentionnerStaff = config.Ticket?.mentionnerStaff ?? true;
        const mentions = [`<@${membre.id}>`, ...(mentionnerStaff ? roles.map((id) => `<@&${id}>`) : [])].join(" ");
        const accueil = construireAccueil(guild, membre.id, membre.user.username, numero);

        const message = await salon.send({
            content: mentions,
            ...accueil,
            allowedMentions: { users: [membre.id], roles: mentionnerStaff ? roles : [] },
        });

        await requete(client, "UPDATE tickets SET messageID = ? WHERE channelID = ?", [message.id, salon.id]);

        return repondre(interaction, `✅ Ton ticket a été créé : <#${salon.id}>`);

    } catch (err) {
        console.error("[tickets] Erreur à l'ouverture :", err);

        // Évite de laisser un salon à moitié créé
        if (salon) {
            await requete(
                client,
                "UPDATE tickets SET statut = 'ferme', fermeLe = NOW(), raison = ?, supprime = 1 WHERE channelID = ?",
                ["Erreur à l'ouverture", salon.id]
            ).catch(() => {});
            await salon.delete("Erreur à l'ouverture du ticket").catch(() => {});
        }
        return repondre(interaction, "❌ Une erreur est survenue lors de la création du ticket.");
    } finally {
        ouverturesEnCours.delete(cle);
    }
}

// ─── Qui peut fermer un ticket ? ─────────────────────────────────────────────
function peutFermer(membre, ticket, row) {
    if (ticket.userID === membre.id && (config.Ticket?.createurPeutFermer ?? true)) return true;
    if (membre.permissions.has(PermissionFlagsBits.ManageChannels)) return true;
    return rolesStaff(row).some((id) => membre.roles.cache.has(id));
}

// ─── Bouton "Fermer" : ouvre une fenêtre pour saisir la raison ───────────────
async function demanderFermeture(client, interaction) {
    const ticket = await getTicketOuvert(client, interaction.channelId);
    if (!ticket) return repondre(interaction, "❌ Ce ticket n'est pas (ou plus) enregistré comme ouvert.");

    const row = await getConfig(client, interaction.guild.id);
    if (!peutFermer(interaction.member, ticket, row)) {
        return repondre(interaction, "❌ Tu n'as pas la permission de fermer ce ticket.");
    }

    const modal = new ModalBuilder()
        .setCustomId(ID_MODAL_FERMER)
        .setTitle("Fermer le ticket")
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId(ID_RAISON)
                    .setLabel("Raison de la fermeture (facultatif)")
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false)
                    .setMaxLength(500)
            )
        );

    return interaction.showModal(modal);
}

// ─── Validation de la fenêtre : fermeture du ticket ──────────────────────────
const fermeturesEnCours = new Set();

async function confirmerFermeture(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

    const guild = interaction.guild;
    const salon = interaction.channel;
    const ticket = await getTicketOuvert(client, interaction.channelId);

    if (!ticket) return repondre(interaction, "❌ Ce ticket n'est pas (ou plus) enregistré comme ouvert.");

    const row = await getConfig(client, guild.id);
    if (!peutFermer(interaction.member, ticket, row)) {
        return repondre(interaction, "❌ Tu n'as pas la permission de fermer ce ticket.");
    }

    if (fermeturesEnCours.has(salon.id)) return repondre(interaction, "⏳ Ce ticket est déjà en cours de fermeture.");
    fermeturesEnCours.add(salon.id);

    const raison = interaction.fields.getTextInputValue(ID_RAISON).trim().slice(0, 500);
    const numero = String(ticket.numero).padStart(4, "0");
    const delai = Math.max(Number(config.Ticket?.delaiSuppression) || 5, 1);

    try {
        // ─── 1. Transcript (HTML) de la conversation ────────────────────────
        let fichier = null;
        try {
            fichier = await createTranscript(salon, {
                limit: -1,
                returnType: "attachment",
                filename: `ticket-${numero}.html`,
                saveImages: false,
                poweredBy: false,
                footerText: "{number} message{s} exporté{s}",
            });
        } catch (err) {
            console.error("[tickets] Transcript impossible :", err.message);
        }

        const ouvertLe = Math.floor(new Date(ticket.creeLe).getTime() / 1000);

        // ─── 2. Envoi dans le salon de logs ─────────────────────────────────
        const salonLogs = row?.logsChannelID ? guild.channels.cache.get(row.logsChannelID) : null;
        if (salonLogs?.isTextBased()) {
            const embedLogs = new EmbedBuilder()
                .setColor("Red")
                .setTitle(`🔒 Ticket #${numero} fermé`)
                .addFields(
                    { name: "👤 Ouvert par", value: `<@${ticket.userID}>\n\`${ticket.userID}\``, inline: true },
                    { name: "🔒 Fermé par", value: `<@${interaction.user.id}>\n\`${interaction.user.id}\``, inline: true },
                    { name: "🕒 Ouvert le", value: `<t:${ouvertLe}:F>`, inline: false },
                    { name: "📝 Raison", value: raison || "Aucune raison donnée", inline: false },
                    { name: "📄 Transcript", value: fichier ? "Fichier joint (à ouvrir dans un navigateur)" : "❌ Non disponible", inline: false }
                )
                .setTimestamp();

            await salonLogs.send({
                embeds: [embedLogs],
                files: fichier ? [fichier] : [],
                allowedMentions: { parse: [] },
            }).catch((err) => console.error("[tickets] Envoi des logs impossible :", err.message));
        }

        // ─── 3. Transcript en MP à la personne qui a ouvert le ticket ───────
        if (config.Ticket?.mpTranscript ?? true) {
            try {
                const createur = await client.users.fetch(ticket.userID);
                await createur.send({
                    embeds: [
                        new EmbedBuilder()
                            .setColor("Red")
                            .setTitle(`🔒 Ton ticket #${numero} a été fermé`)
                            .setDescription(`Serveur : **${guild.name}**\n📝 Raison : ${raison || "Aucune raison donnée"}`)
                            .setTimestamp(),
                    ],
                    files: fichier ? [fichier] : [],
                });
            } catch { /* MP fermés ou utilisateur introuvable */ }
        }

        // ─── 4. Ticket marqué comme fermé en base ───────────────────────────
        await requete(
            client,
            "UPDATE tickets SET statut = 'ferme', fermeLe = NOW(), fermePar = ?, raison = ? WHERE id = ? AND statut = 'ouvert'",
            [interaction.user.id, raison || null, ticket.id]
        );

        // ─── 5. Message d'adieu puis suppression du salon ───────────────────
        await salon.send({
            content: `🔒 Ticket fermé par <@${interaction.user.id}>.` +
                (raison ? `\n📝 Raison : ${raison}` : "") +
                `\n\nCe salon sera supprimé dans **${delai}** seconde(s).`,
            allowedMentions: { parse: [] },
        }).catch(() => {});

        await interaction.editReply({ content: "✅ Ticket fermé." }).catch(() => {});

        await attendre(delai * 1000);

        try {
            await salon.delete(`Ticket #${numero} fermé par ${interaction.user.username}`);
            await requete(client, "UPDATE tickets SET supprime = 1 WHERE id = ?", [ticket.id]);
        } catch (err) {
            // Pas grave : le salon sera supprimé au prochain démarrage (voir synchroniserTickets)
            console.error("[tickets] Suppression du salon impossible :", err.message);
        }
    } finally {
        fermeturesEnCours.delete(salon.id);
    }
}

// ─── Point d'entrée appelé par Events/interactionCreate.js ───────────────────
// Retourne true si l'interaction concernait les tickets.
async function gererTicket(client, interaction) {
    const id = interaction.customId ?? "";
    if (!id.startsWith("ticket_") || !interaction.guild) return false;

    try {
        if (interaction.isButton() && id === ID_OUVRIR) {
            await ouvrirTicket(client, interaction);
        } else if (interaction.isButton() && id === ID_FERMER) {
            await demanderFermeture(client, interaction);
        } else if (interaction.isModalSubmit() && id === ID_MODAL_FERMER) {
            await confirmerFermeture(client, interaction);
        } else {
            return false;
        }
    } catch (err) {
        console.error("[tickets] Erreur :", err);
        await repondre(interaction, "❌ Une erreur est survenue.");
    }

    return true;
}

// ─── Au démarrage du bot ─────────────────────────────────────────────────────
// 1. Met à jour le message d'ouverture de chaque serveur avec le texte actuel de config.js
// 2. Met à jour le message d'accueil des tickets encore ouverts
// 3. Referme les tickets dont le salon a été supprimé et supprime les salons des tickets fermés
async function synchroniserTickets(client) {
    // ─── 1. Messages d'ouverture ─────────────────────────────────────────────
    const configs = await requete(client, "SELECT * FROM ticket_config");
    let panneaux = 0;

    for (const row of configs) {
        const guild = client.guilds.cache.get(row.guildID);
        if (!guild || !guild.available) continue;

        try {
            await publierPanneau(client, guild, row);
            panneaux++;
        } catch (err) {
            console.error(`[tickets] Message d'ouverture impossible sur ${guild.name} :`, err.message);
        }
    }

    // ─── 2 et 3. Tickets ─────────────────────────────────────────────────────
    const tickets = await requete(
        client,
        "SELECT * FROM tickets WHERE statut = 'ouvert' OR (statut = 'ferme' AND supprime = 0)"
    );

    let actualises = 0;
    let refermes = 0;
    let supprimes = 0;

    for (const t of tickets) {
        const guild = client.guilds.cache.get(t.guildID);
        if (!guild || !guild.available) continue;

        const salon = guild.channels.cache.get(t.channelID);

        if (t.statut === "ouvert") {
            if (!salon) {
                await requete(
                    client,
                    "UPDATE tickets SET statut = 'ferme', fermeLe = NOW(), raison = ?, supprime = 1 WHERE id = ?",
                    ["Salon supprimé", t.id]
                );
                refermes++;
                continue;
            }

            if (t.messageID) {
                const message = await salon.messages.fetch(t.messageID).catch(() => null);
                if (message && message.author.id === client.user.id) {
                    const user = await client.users.fetch(t.userID).catch(() => null);
                    const accueil = construireAccueil(guild, t.userID, user?.username ?? "", t.numero);
                    const ok = await message.edit({ embeds: accueil.embeds, components: accueil.components }).then(() => true).catch(() => false);
                    if (ok) actualises++;
                }
            }
        } else {
            // Ticket fermé dont le salon n'a pas pu être supprimé (ex : redémarrage pendant le délai)
            if (salon) {
                const ok = await salon.delete("Ticket fermé (nettoyage au démarrage)").then(() => true).catch(() => false);
                if (!ok) continue;
                supprimes++;
            }
            await requete(client, "UPDATE tickets SET supprime = 1 WHERE id = ?", [t.id]);
        }
    }

    if (configs.length > 0 || tickets.length > 0) {
        console.log(
            `[tickets] \x1B[33mSynchronisation\x1B[0m : ${panneaux} message(s) d'ouverture, ` +
            `${actualises} ticket(s) mis à jour, ${refermes} refermé(s), ${supprimes} salon(s) supprimé(s).`
        );
    }
}

module.exports = { gererTicket, synchroniserTickets, publierPanneau, getConfig, requete };
