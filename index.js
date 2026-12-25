const { Client, GatewayIntentBits, Collection } = require("discord.js");
const secure = require("./secure/secure"); // token + identifiants BDD

const loadDatabase = require("./Loaders/loadDatabase");
const loadEvents = require("./Loaders/loadEvents");
const loadCommands = require("./Loaders/loadCommands");

//console.log("🔎 index.js v3 chargé (avec client.commands)");

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent,
    ],
});

// -------------------- creer un vocal
client.createdChannels = new Set();




// ─── Collections utilisées par les commandes ────────────────────────────────
client.commands = new Collection();
client.aliases = new Collection();
client.createdChannels = new Set(); // utilisé par ready.js pour les vocaux privés

(async () => {
    try {
        // ─── Base de données (doit être prête AVANT le login) ────────────────
        client.db = await loadDatabase();

        // ─── Chargement des events / commandes ──────────────────────────────
        loadEvents(client);
        loadCommands(client);

        // ─── Connexion Discord ───────────────────────────────────────────────
        await client.login(secure.token);
    } catch (err) {
        console.error("❌  Démarrage impossible :", err);
        process.exit(1);
    }
})();