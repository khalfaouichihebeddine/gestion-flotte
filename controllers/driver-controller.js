const driverModel = require('../models/driver-model');
const driverFuelModel = require('../models/driver-fuel-model');

async function searchVehicles(req, res) {
  const matricule = req.query.q;
  if (matricule !== undefined && (typeof matricule !== 'string' || matricule.trim().length > 100)) {
    return res.status(400).json({ error: 'Recherche de matricule invalide.' });
  }
  res.json(await driverModel.searchActiveVehicles(matricule, req.authenticatedUser.id));
}

async function lastOdometer(req, res) {
  if (!/^[1-9]\d*$/.test(req.params.id)) {
    return res.status(400).json({ error: 'Identifiant de véhicule invalide.' });
  }
  const vehicle = await driverModel.getActiveVehicleOdometer(req.params.id);
  if (!vehicle) return res.status(404).json({ error: 'Véhicule actif introuvable.' });
  res.json({
    id: vehicle.id,
    matricule: vehicle.matricule,
    dernierCompteur: vehicle.dernier_compteur === null ? null : Number(vehicle.dernier_compteur)
  });
}

async function createFuelEntry(req, res) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Données invalides.' });
  }
  const result = await driverFuelModel.create({
    vehiculeId: body.vehiculeId,
    userId: req.authenticatedUser.id,
    email: req.authenticatedUser.email,
    montant: body.montant,
    compteur: body.compteur,
    clientUuid: body.clientUuid,
    note: body.note
  });
  res.status(result.duplicate ? 200 : 201).json(result);
}

async function ownFuelEntries(req, res) {
  res.json(await driverModel.listOwnFuelEntries(req.authenticatedUser.id));
}

module.exports = { searchVehicles, lastOdometer, createFuelEntry, ownFuelEntries };
