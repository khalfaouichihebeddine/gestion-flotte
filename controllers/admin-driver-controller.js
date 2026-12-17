const bcrypt = require('bcryptjs');
const userModel = require('../models/user-model');
const { validateDriverPassword } = require('../validation/password-validation');
const { validateRow } = require('../validation/data-validation');

const bcryptRounds = 12;

async function listAccess(req, res) {
  res.json(await userModel.listDriverAccess());
}

function markNoStore(res) {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
}

function chauffeurId(req) {
  if (!/^[1-9]\d*$/.test(req.params.id)) {
    const error = new Error('Identifiant de chauffeur invalide.');
    error.status = 400;
    throw error;
  }
  return req.params.id;
}

function requestPassword(req) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    const error = new Error('Données invalides.');
    error.status = 400;
    throw error;
  }
  return validateDriverPassword(req.body.password);
}

async function createAccess(req, res) {
  const id = chauffeurId(req);
  const password = requestPassword(req);
  const email = req.body.email;
  if (typeof email !== 'string' || !email.trim()) {
    const error = new Error('Adresse e-mail du chauffeur obligatoire.');
    error.status = 400;
    throw error;
  }
  const normalizedEmail = email.trim();
  validateRow('chauffeurs', { email: normalizedEmail });
  const passwordHash = await bcrypt.hash(password, bcryptRounds);
  const user = await userModel.createDriverAccess(id, normalizedEmail, passwordHash);
  markNoStore(res);
  res.status(201).json({ email: user.email, password });
}

async function resetPassword(req, res) {
  const id = chauffeurId(req);
  const password = requestPassword(req);
  const passwordHash = await bcrypt.hash(password, bcryptRounds);
  const user = await userModel.resetDriverPassword(id, passwordHash);
  markNoStore(res);
  res.json({ email: user.email, password });
}

async function disableAccess(req, res) {
  const id = chauffeurId(req);
  await userModel.disableDriverAccount(id);
  res.status(204).end();
}

async function enableAccess(req, res) {
  const id = chauffeurId(req);
  const user = await userModel.enableDriverAccount(id);
  res.json({ email: user.email, active: user.active });
}

module.exports = { listAccess, createAccess, resetPassword, disableAccess, enableAccess };
