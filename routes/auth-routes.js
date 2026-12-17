const express = require('express');
const authController = require('../controllers/auth-controller');
const asyncRoute = require('../middleware/async-route');

const router = express.Router();

router.get('/me', authController.me);
router.post('/login', asyncRoute(authController.login));
router.post('/logout', authController.logout);

module.exports = router;
