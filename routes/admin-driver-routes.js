const express = require('express');
const adminDriverController = require('../controllers/admin-driver-controller');
const asyncRoute = require('../middleware/async-route');
const requireAuthentication = require('../middleware/require-authentication');
const requireAdmin = require('../middleware/require-admin');

const router = express.Router();

router.use(asyncRoute(requireAuthentication));
router.use(requireAdmin);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
  next();
});

router.get('/chauffeurs/access', asyncRoute(adminDriverController.listAccess));
router.post('/chauffeurs/:id/access', asyncRoute(adminDriverController.createAccess));
router.post('/chauffeurs/:id/access/reset', asyncRoute(adminDriverController.resetPassword));
router.post('/chauffeurs/:id/access/disable', asyncRoute(adminDriverController.disableAccess));
router.post('/chauffeurs/:id/access/enable', asyncRoute(adminDriverController.enableAccess));

module.exports = router;
