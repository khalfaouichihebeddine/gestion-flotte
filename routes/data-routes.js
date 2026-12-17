const express = require('express');
const dataController = require('../controllers/data-controller');
const asyncRoute = require('../middleware/async-route');
const requireAuthentication = require('../middleware/require-authentication');
const requireAdmin = require('../middleware/require-admin');
const rejectDriver = require('../middleware/reject-driver');

const router = express.Router();

router.use(asyncRoute(requireAuthentication));
router.use(rejectDriver);

router.get('/historique', asyncRoute(dataController.listHistory));
router.get('/:table', asyncRoute(dataController.listTable));
router.post('/import', requireAdmin, asyncRoute(dataController.importData));
router.post('/:table', requireAdmin, asyncRoute(dataController.createRow));
router.patch('/vehicules/by-chauffeur/:id', requireAdmin, asyncRoute(dataController.clearDriverAssignments));
router.put('/:table/:id', requireAdmin, asyncRoute(dataController.updateRow));
router.delete('/historique', requireAdmin, asyncRoute(dataController.clearHistory));
router.delete('/historique/:id', requireAdmin, asyncRoute(dataController.deleteHistoryRow));
router.delete('/:table/:id', requireAdmin, asyncRoute(dataController.deleteRow));

module.exports = router;
