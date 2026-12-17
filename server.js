require('dotenv').config();

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const { Pool, types } = require('pg');
types.setTypeParser(1082, value => value);

const requiredEnvironment = ['DATABASE_URL', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'SESSION_SECRET'];
const missingEnvironment = requiredEnvironment.filter(name => !process.env[name]);
if (missingEnvironment.length) {
  throw new Error('Missing required environment variables: ' + missingEnvironment.join(', '));
}
if (process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const port = Number(process.env.PORT || 3000);
const tables = {
  chauffeurs: ['nom', 'telephone'],
  vehicules: ['matricule', 'type', 'filiale', 'chauffeur_id', 'statut', 'visite_fin', 'visite_debut', 'assurance_fin', 'assurance_debut', 'taxe_fin', 'taxe_debut', 'carte_fin', 'carte_debut'],
  reparations: ['vehicule_id', 'date_reparation', 'pieces', 'num_piece', 'montant', 'observation'],
  carburant: ['vehicule_id', 'mois', 'litres', 'montant', 'index_debut', 'index_fin']
};
const validStatuts = ['Actif', 'Non actif', 'En panne'];
const cookieSecure = process.env.COOKIE_SECURE === 'true';
const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const passwordDigest = value => crypto.createHash('sha256').update(value).digest();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(session({
  name: 'fleet.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'strict', secure: cookieSecure, maxAge: 8 * 60 * 60 * 1000 }
}));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/script.js', (req, res) => res.sendFile(path.join(__dirname, 'script.js')));
app.get('/style.css', (req, res) => res.sendFile(path.join(__dirname, 'style.css')));

app.get('/api/auth/me', (req, res) => res.json({ authenticated: Boolean(req.session.authenticated) }));
app.post('/api/auth/login', (req, res, next) => {
  const { email, password } = req.body || {};
  const expectedPassword = passwordDigest(process.env.ADMIN_PASSWORD);
  const suppliedPassword = passwordDigest(typeof password === 'string' ? password : '');
  const validEmail = typeof email === 'string' && email.trim().toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase();
  if (!validEmail || !crypto.timingSafeEqual(expectedPassword, suppliedPassword)) {
    return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' });
  }
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.authenticated = true;
    req.session.save(saveError => {
      if (saveError) return next(saveError);
      res.json({ authenticated: true });
    });
  });
});
app.post('/api/auth/logout', (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie('fleet.sid', { httpOnly: true, sameSite: 'strict', secure: cookieSecure });
    res.status(204).end();
  });
});

function requireAuthentication(req, res, next) {
  if (!req.session.authenticated) return res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
  next();
}

function getTable(table) {
  if (!Object.prototype.hasOwnProperty.call(tables, table)) {
    const error = new Error('Table inconnue.');
    error.status = 404;
    throw error;
  }
  return tables[table];
}

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function validateRow(table, body) {
  if (table === 'chauffeurs' && Object.prototype.hasOwnProperty.call(body, 'nom')) {
    if (typeof body.nom !== 'string' || !body.nom.trim()) throw badRequest('Le nom du chauffeur est obligatoire.');
  }
  if (table === 'vehicules') {
    if (Object.prototype.hasOwnProperty.call(body, 'matricule') && (typeof body.matricule !== 'string' || !body.matricule.trim())) {
      throw badRequest('Le matricule est obligatoire.');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'statut') && !validStatuts.includes(body.statut)) {
      throw badRequest('Statut de véhicule invalide.');
    }
  }
  const nonNegativeCols = table === 'reparations'
    ? ['montant']
    : table === 'carburant'
      ? ['litres', 'montant']
      : [];
  for (const col of nonNegativeCols) {
    if (Object.prototype.hasOwnProperty.call(body, col) && body[col] !== null) {
      const n = Number(body[col]);
      if (!Number.isFinite(n) || n < 0) throw badRequest('La valeur de ' + col + ' doit être un nombre positif ou nul.');
    }
  }
  if (table === 'carburant') {
    for (const col of ['index_debut', 'index_fin']) {
      if (Object.prototype.hasOwnProperty.call(body, col) && body[col] !== null) {
        const n = Number(body[col]);
        if (!Number.isInteger(n) || n < 1) throw badRequest('La valeur de ' + col + ' doit être un entier supérieur ou égal à 1.');
      }
    }
  }
}

function readRow(table, body) {
  const columns = getTable(table);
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

const entityLabels = {
  vehicules: 'Véhicule',
  chauffeurs: 'Chauffeur',
  reparations: 'Réparation',
  carburant: 'Carburant'
};
const fieldLabels = {
  matricule: 'Matricule',
  type: 'Type',
  filiale: 'Filiale',
  chauffeur_id: 'Chauffeur',
  statut: 'Statut',
  visite_fin: 'Visite technique',
  assurance_fin: 'Assurance',
  taxe_fin: 'Taxe / vignette',
  carte_fin: 'Carte d’exploitation',
  nom: 'Nom',
  telephone: 'Téléphone',
  date_reparation: 'Date',
  pieces: 'Réparation',
  num_piece: 'N° pièce',
  montant: 'Montant',
  observation: 'Observation',
  mois: 'Période',
  litres: 'Litres',
  index_debut: 'Index début',
  index_fin: 'Compteur'
};

async function resolveLabel(table, row) {
  if (!row) return '';
  if (table === 'vehicules') return row.matricule || '';
  if (table === 'chauffeurs') return row.nom || '';
  let plate = '';
  if (row.vehicule_id) {
    const v = await pool.query('SELECT matricule FROM vehicules WHERE id = $1', [row.vehicule_id]);
    plate = v.rows[0] ? v.rows[0].matricule : '';
  }
  if (table === 'reparations') return [plate, row.pieces].filter(Boolean).join(' · ');
  if (table === 'carburant') return [plate, row.mois].filter(Boolean).join(' · ');
  return plate;
}

function summarizeDetails(table, action, row, body) {
  if (action === 'Modification' && body) {
    const keys = Object.keys(body).filter(k => k !== 'vehicule_id' && !k.endsWith('_debut'));
    const shown = keys.length ? keys : Object.keys(body);
    if (shown.length <= 2) {
      return shown.map(k => (fieldLabels[k] || k) + ' : ' + (body[k] == null || body[k] === '' ? '—' : body[k])).join(' · ');
    }
    return shown.map(k => fieldLabels[k] || k).join(', ');
  }
  if (!row) return '';
  if (table === 'vehicules') return [row.type, row.filiale, row.statut].filter(Boolean).join(' · ');
  if (table === 'chauffeurs') return row.telephone || '';
  if (table === 'reparations') return [row.date_reparation, row.num_piece, row.montant != null ? row.montant + ' DT' : ''].filter(Boolean).join(' · ');
  if (table === 'carburant') return [row.index_fin != null ? 'Compteur ' + Math.round(Number(row.index_fin)) : '', Number(row.litres) > 0 ? row.litres + ' L' : '', Number(row.montant) > 0 ? row.montant + ' DT' : ''].filter(Boolean).join(' · ');
  return '';
}

async function logHistory(action, table, row, body = null) {
  try {
    const entite = entityLabels[table] || table;
    const libelle = await resolveLabel(table, row);
    const details = summarizeDetails(table, action, row, body);
    await pool.query(
      'INSERT INTO historique (action, entite, enregistrement_id, libelle, details) VALUES ($1, $2, $3, $4, $5)',
      [action, entite, row && row.id != null ? row.id : null, libelle || null, details || null]
    );
  } catch (error) {
    console.error('History log failed:', error.message);
  }
}

app.use('/api/data', requireAuthentication);
app.get('/api/data/historique', asyncRoute(async (req, res) => {
  const result = await pool.query(
    'SELECT id, created_at, action, entite, enregistrement_id, libelle, details FROM historique ORDER BY id DESC LIMIT 300'
  );
  res.json(result.rows);
}));
app.get('/api/data/:table', asyncRoute(async (req, res) => {
  getTable(req.params.table);
  const result = await pool.query('SELECT * FROM ' + req.params.table + ' ORDER BY id');
  res.json(result.rows);
}));

app.post('/api/data/:table', asyncRoute(async (req, res) => {
  const entries = readRow(req.params.table, req.body);
  const columns = entries.map(([column]) => column);
  const values = entries.map(([, value]) => value);
  const names = columns.join(', ');
  const placeholders = values.map((_, index) => '$' + (index + 1)).join(', ');
  let conflict = '';
  if (req.query.upsert === '1') {
    if (req.params.table !== 'carburant') {
      return res.status(400).json({ error: 'La mise à jour par conflit est réservée au carburant.' });
    }
    const updates = columns.filter(column => column !== 'vehicule_id' && column !== 'mois');
    if (!columns.includes('vehicule_id') || !columns.includes('mois') || !updates.length) {
      return res.status(400).json({ error: 'Données insuffisantes pour mettre à jour le carburant.' });
    }
    conflict = ' ON CONFLICT (vehicule_id, mois) DO UPDATE SET ' +
      updates.map(column => column + ' = EXCLUDED.' + column).join(', ');
  }
  const result = await pool.query(
    'INSERT INTO ' + req.params.table + ' (' + names + ') VALUES (' + placeholders + ')' + conflict + ' RETURNING *',
    values
  );
  await logHistory('Ajout', req.params.table, result.rows[0]);
  res.status(201).json(result.rows[0]);
}));

app.patch('/api/data/vehicules/by-chauffeur/:id', asyncRoute(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  await pool.query('UPDATE vehicules SET chauffeur_id = NULL WHERE chauffeur_id = $1', [req.params.id]);
  res.status(204).end();
}));

app.put('/api/data/:table/:id', asyncRoute(async (req, res) => {
  const entries = readRow(req.params.table, req.body);
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const assignments = entries.map(([column], index) => column + ' = $' + (index + 1)).join(', ');
  const values = entries.map(([, value]) => value);
  values.push(req.params.id);
  const result = await pool.query(
    'UPDATE ' + req.params.table + ' SET ' + assignments + ' WHERE id = $' + values.length + ' RETURNING *',
    values
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Enregistrement introuvable.' });
  await logHistory('Modification', req.params.table, result.rows[0], req.body);
  res.json(result.rows[0]);
}));

app.delete('/api/data/historique', asyncRoute(async (req, res) => {
  await pool.query('DELETE FROM historique');
  res.status(204).end();
}));

app.delete('/api/data/historique/:id', asyncRoute(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const result = await pool.query('DELETE FROM historique WHERE id = $1', [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Enregistrement introuvable.' });
  res.status(204).end();
}));

app.delete('/api/data/:table/:id', asyncRoute(async (req, res) => {
  getTable(req.params.table);
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const result = await pool.query('DELETE FROM ' + req.params.table + ' WHERE id = $1 RETURNING *', [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Enregistrement introuvable.' });
  await logHistory('Suppression', req.params.table, result.rows[0]);
  res.status(204).end();
}));

app.use((req, res) => res.status(404).json({ error: 'Ressource introuvable.' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === '23505') return res.status(409).json({ error: 'Un enregistrement avec cette valeur existe déjà.' });
  if (error.code === '23503') return res.status(400).json({ error: 'Une référence liée est invalide.' });
  if (error.code && error.code.startsWith('22')) return res.status(400).json({ error: 'Une valeur fournie est invalide.' });
  if (error.status) return res.status(error.status).json({ error: error.message });
  console.error('Request failed:', error.message);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

async function start() {
  await pool.query('SELECT 1');
  await pool.query("DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'vehicules') THEN ALTER TABLE vehicules ADD COLUMN IF NOT EXISTS statut TEXT NOT NULL DEFAULT 'Actif'; END IF; END $$;");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS historique (
      id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      action TEXT NOT NULL,
      entite TEXT NOT NULL,
      enregistrement_id BIGINT,
      libelle TEXT,
      details TEXT
    );
    CREATE INDEX IF NOT EXISTS historique_created_at_idx ON historique (created_at DESC, id DESC);
  `);
  app.listen(port, '127.0.0.1', () => {
    console.log('Fleet app listening at http://127.0.0.1:' + port);
  });
}

start().catch(error => {
  console.error('Could not start the app:', error.message);
  process.exitCode = 1;
});
