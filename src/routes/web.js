const express = require('express');
const router = express.Router();

const site = require('../data/site.json');
const pageController = require('../controllers/pageController.js');

router.get('/', pageController.home);

for (const name of Object.keys(site.pages)) {
    if (name !== 'home') {
        router.get(`/${name}`, pageController[name]);
    }
}

module.exports = router;
