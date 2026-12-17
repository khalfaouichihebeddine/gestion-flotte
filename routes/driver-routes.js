const express = require('express');
const driverController = require('../controllers/driver-controller');
const asyncRoute = require('../middleware/async-route');
const requireAuthentication = require('../middleware/require-authentication');
const requireDriver = require('../middleware/require-driver');

const router = express.Router();

router.use(asyncRoute(requireAuthentication));
router.use(requireDriver);

router.get('/vehicles', asyncRoute(driverController.searchVehicles));
router.get('/vehicles/:id/odometer', asyncRoute(driverController.lastOdometer));
router.get('/fuel', asyncRoute(driverController.ownFuelEntries));
router.post('/fuel', asyncRoute(driverController.createFuelEntry));

module.exports = router;
