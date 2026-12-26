const mysql = require("mysql");
const util = require("util");
const secure = require("../secure/secure");

module.exports = async () => {
    const pool = mysql.createPool({
        host: secure.host_bdd,
        user: secure.user,
        password: secure.password,
        database: secure.database,
        connectionLimit: 10,
        // Renvoie une connexion valide même après une coupure réseau
        waitForConnections: true,
        queueLimit: 0,
    });

    // Empêche le process de planter si une connexion du pool tombe en erreur
    pool.on("error", (err) => {
        console.error("⚠️  Erreur MySQL (pool) interceptée :", err.code || err.message);
    });

    // Permet d'utiliser pool.query avec async/await si besoin ailleurs
    const query = util.promisify(pool.query).bind(pool);

    const tables = [
        `CREATE TABLE IF NOT EXISTS privatevoc (
            guildID VARCHAR(100) NOT NULL,
            categoryID VARCHAR(100) NOT NULL,
            channelID VARCHAR(100) NOT NULL,
            PRIMARY KEY (guildID)
        ) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4;`,

        `CREATE TABLE IF NOT EXISTS rdv (
            id INT(11) NOT NULL AUTO_INCREMENT,
            guild_id VARCHAR(255) NOT NULL,
            channel_id VARCHAR(255) NOT NULL,
            creator_id VARCHAR(255) NOT NULL,
            titre VARCHAR(255) NOT NULL,
            description TEXT DEFAULT NULL,
            rdv_date DATETIME NOT NULL,
            mention_user VARCHAR(255) DEFAULT NULL,
            mention_role VARCHAR(255) DEFAULT NULL,
            rappel_envoye TINYINT(1) DEFAULT 0,
            PRIMARY KEY (id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

        `CREATE TABLE IF NOT EXISTS server (
            guild VARCHAR(100) NOT NULL,
            PRIMARY KEY (guild)
        ) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4;`,

        `CREATE TABLE IF NOT EXISTS piege (
            guildID VARCHAR(100) NOT NULL,
            channelID VARCHAR(100) NOT NULL,
            PRIMARY KEY (guildID)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

        `CREATE TABLE IF NOT EXISTS ticket_config (
            guildID VARCHAR(100) NOT NULL,
            categoryID VARCHAR(100) NOT NULL,
            logsChannelID VARCHAR(100) DEFAULT NULL,
            staffRoles VARCHAR(500) NOT NULL DEFAULT '',
            panelChannelID VARCHAR(100) NOT NULL,
            panelMessageID VARCHAR(100) DEFAULT NULL,
            compteur INT(11) NOT NULL DEFAULT 0,
            PRIMARY KEY (guildID)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

        `CREATE TABLE IF NOT EXISTS tickets (
            id INT(11) NOT NULL AUTO_INCREMENT,
            guildID VARCHAR(100) NOT NULL,
            channelID VARCHAR(100) NOT NULL,
            userID VARCHAR(100) NOT NULL,
            numero INT(11) NOT NULL,
            messageID VARCHAR(100) DEFAULT NULL,
            statut VARCHAR(10) NOT NULL DEFAULT 'ouvert',
            raison TEXT DEFAULT NULL,
            creeLe DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            fermeLe DATETIME DEFAULT NULL,
            fermePar VARCHAR(100) DEFAULT NULL,
            supprime TINYINT(1) NOT NULL DEFAULT 0,
            PRIMARY KEY (id),
            UNIQUE KEY channelID (channelID),
            KEY guild_statut (guildID, statut)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
    ];

    // Test de connexion initial (le pool ouvre les connexions à la demande,
    // donc on vérifie explicitement qu'on arrive à en obtenir une au démarrage)
    await new Promise((resolve, reject) => {
        pool.getConnection((err, connection) => {
            if (err) {
                console.error("❌ Erreur connexion MySQL :", err);
                return reject(err);
            }
            connection.release();
            //console.log("==     Connexion à la base de données \x1B[32mréussie\x1B[0m     ==");
            resolve();
        });
    });

    try {
        for (const table of tables) {
            await query(table);
        }
        //console.log("==     Tables vérifiées / créées avec \x1B[32msuccès\x1B[0m      ==");
    } catch (tableErr) {
        console.error("❌ Erreur lors de la création des tables :", tableErr);
        throw tableErr;
    }

    // Le reste du code (ready.js, events, commandes) utilise client.db.query(...)
    // avec la syntaxe callback classique du package "mysql" : le pool est
    // compatible avec cette même API, donc rien d'autre à changer ailleurs.
    return pool;
};