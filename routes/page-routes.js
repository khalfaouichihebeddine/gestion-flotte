const express = require('express');
const pageController = require('../controllers/page-controller');

const router = express.Router();

router.get('/', pageController.index);
router.get('/script.js', pageController.script);
router.get('/style.css', pageController.style);

module.exports = router;
