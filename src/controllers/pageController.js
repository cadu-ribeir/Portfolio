const site = require('../data/site.json');

exports.home = (req, res) => {
    res.render('pages/home', {
        title: site.pages.home,
        activePage: 'home'
    });
};
