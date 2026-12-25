const fs = require('fs')

module.exports = async client => {

    fs.readdirSync("./Events").filter(f => f.endsWith(".js")).forEach(async file => {

        let event = require(`../Events/${file}`)
        client.on(file.split(".js").join(""), event.bind(null, client))
        //console.log(`L'event ${file} est bien exécuté !`)
    })
}