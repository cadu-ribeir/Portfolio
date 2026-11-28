const site = require('../data/site.json');

// Cria um controller para cada página listada em src/data/site.json -> "pages".
// Ex.: "projetos" renderiza views/pages/projetos.ejs com o título "Projetos".
const controllers = {};

for (const name of Object.keys(site.pages)) {
    controllers[name] = (req, res) => {
        res.render(`pages/${name}`, {
            title: site.pages[name],
            activePage: name
        });
    };
}

module.exports = controllers;
