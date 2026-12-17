const express = require('express');
const healthController = require('../controllers/health-controller');
const asyncRoute = require('../middleware/async-route');

const router = express.Router();

router.get('/', asyncRoute(healthController.check));

module.exports = router;
