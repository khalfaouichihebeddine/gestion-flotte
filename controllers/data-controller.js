const dataModel = require('../models/data-model');
const historyModel = require('../models/history-model');
const importModel = require('../models/import-model');
const { badRequest, validateRow } = require('../validation/data-validation');

function readRow(table, body) {
  const columns = dataModel.getTableColumns(table);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Données invalides.');
  }
  const entries = Object.entries(body);
  if (!entries.length || entries.some(([column]) => !columns.includes(column))) {
    throw badRequest('Colonnes invalides ou données manquantes.');
  }
  validateRow(table, body);
  return entries;
}

async function listHistory(req, res) {
  const result = await historyModel.list();
  res.json(result.rows);
}

async function listTable(req, res) {
  dataModel.getTableColumns(req.params.table);
  const result = await dataModel.list(req.params.table);
  res.json(result.rows);
}

async function createRow(req, res) {
  const entries = readRow(req.params.table, req.body);
  const upsert = req.query.upsert === '1';
  if (upsert) {
    if (req.params.table !== 'carburant') {
      return res.status(400).json({ error: 'La mise à jour par conflit est réservée au carburant.' });
    }
    const columns = entries.map(([column]) => column);
    const updates = columns.filter(column => column !== 'vehicule_id' && column !== 'mois');
    if (!columns.includes('vehicule_id') || !columns.includes('mois') || !updates.length) {
      return res.status(400).json({ error: 'Données insuffisantes pour mettre à jour le carburant.' });
    }
  }

  const result = await dataModel.insert(req.params.table, entries, upsert);
  await historyModel.log('Ajout', req.params.table, result.rows[0]);
  res.status(201).json(result.rows[0]);
}

async function clearDriverAssignments(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  await dataModel.clearDriverAssignments(req.params.id);
  res.status(204).end();
}

async function updateRow(req, res) {
  const entries = readRow(req.params.table, req.body);
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const result = await dataModel.update(req.params.table, entries, req.params.id);
  if (!result.rowCount) return res.status(404).json({ error: 'Enregistrement introuvable.' });
  await historyModel.log('Modification', req.params.table, result.rows[0], req.body);
  res.json(result.rows[0]);
}

async function clearHistory(req, res) {
  await historyModel.clear();
  res.status(204).end();
}

async function deleteHistoryRow(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const result = await historyModel.remove(req.params.id);
  if (!result.rowCount) return res.status(404).json({ error: 'Enregistrement introuvable.' });
  res.status(204).end();
}

async function deleteRow(req, res) {
  dataModel.getTableColumns(req.params.table);
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const result = await dataModel.remove(req.params.table, req.params.id);
  if (!result.rowCount) return res.status(404).json({ error: 'Enregistrement introuvable.' });
  await historyModel.log('Suppression', req.params.table, result.rows[0]);
  res.status(204).end();
}

async function importData(req, res) {
  await importModel.importBackup(req.body);
  res.json({ imported: true });
}

module.exports = {
  readRow,
  listHistory,
  listTable,
  createRow,
  clearDriverAssignments,
  updateRow,
  clearHistory,
  deleteHistoryRow,
  deleteRow,
  importData
};
