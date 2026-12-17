const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptSource = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');
const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const databaseModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'database.js'), 'utf8');
const historyModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'history-model.js'), 'utf8');
const userModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'user-model.js'), 'utf8');
const authModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'auth-model.js'), 'utf8');
const importModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'import-model.js'), 'utf8');
const dataValidationSource = fs.readFileSync(path.join(__dirname, '..', 'validation', 'data-validation.js'), 'utf8');
const dataRoutesSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'data-routes.js'), 'utf8');
const healthRoutesSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'health-routes.js'), 'utf8');
const migrationsDir = path.join(__dirname, '..', 'migrations');
const userMigrationSource = fs.readFileSync(path.join(migrationsDir, '004_users.sql'), 'utf8');
const userManagementScriptSource = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'manage-user.js'), 'utf8');
const systemdServiceSource = fs.readFileSync(path.join(__dirname, '..', 'deploy', 'systemd', 'gestion-flotte.service'), 'utf8');
const nginxConfigSource = fs.readFileSync(path.join(__dirname, '..', 'deploy', 'nginx', 'gestion-flotte.conf'), 'utf8');
const envExampleSource = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
const dbInitSource = fs.readFileSync(path.join(__dirname, '..', 'db-init.js'), 'utf8');
const { pool } = require('../models/database');
const importModel = require('../models/import-model');
const bcrypt = require('bcryptjs');
const authModel = require('../models/auth-model');
const userModel = require('../models/user-model');
const healthController = require('../controllers/health-controller');
const requireAuthentication = require('../middleware/require-authentication');
const requireAdmin = require('../middleware/require-admin');
const { isValidDate, validateRow } = require('../validation/data-validation');
const initialMigrationSource = fs.readFileSync(path.join(migrationsDir, '001_initial.sql'), 'utf8');
const compatibilityMigrationSource = fs.readFileSync(path.join(migrationsDir, '002_server_start_adjustments.sql'), 'utf8');
const sessionMigrationSource = fs.readFileSync(path.join(migrationsDir, '003_app_sessions.sql'), 'utf8');

function createHarness() {
  const elements = new Map();
  const calls = [];
  let nextId = 100;

  function makeEl(id, extra = {}) {
    const el = {
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      style: {},
      open: false,
      hidden: false,
      classList: { add() {}, remove() {}, contains() { return false; } },
      setAttribute() {},
      getAttribute() { return null; },
      showModal() { this.open = true; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      ...extra
    };
    elements.set(id, el);
    return el;
  }

  makeEl('main');
  const statusEl = makeEl('status');
  makeEl('fb');
  makeEl('tabs');
  makeEl('sessionActions');
  makeEl('themeSelect');

  const doc = {
    documentElement: { removeAttribute() {}, setAttribute() {} },
    body: { appendChild() {} },
    querySelector(sel) {
      if (sel === '.bar') return { hidden: false };
      if (sel.startsWith('#')) return elements.get(sel.slice(1)) || null;
      return null;
    },
    addEventListener() {},
    createElement() {
      const el = { click() { sandbox._lastDownload = el.download; }, remove() {} };
      return el;
    }
  };

  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    TextEncoder,
    Uint8Array,
    Uint32Array,
    DataView,
    setTimeout,
    Blob: function () {},
    URL: { createObjectURL: () => '', revokeObjectURL() {} },
    localStorage: { getItem: () => null, setItem() {} },
    document: doc,
    window: { innerWidth: 1280, innerHeight: 720, addEventListener() {} },
    scrollTo() {},
    fetch: async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method: opts.method || 'GET', body });
      if (url === '/api/auth/me') return { ok: true, status: 200, json: async () => ({ authenticated: true }) };
      if (url.startsWith('/api/data/') && (!opts.method || opts.method === 'GET')) {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url.startsWith('/api/data/') && opts.method === 'POST') {
        const id = ++nextId;
        return { ok: true, status: 201, json: async () => ({ id, ...body }) };
      }
      if (url.startsWith('/api/data/') && opts.method === 'PUT') {
        const id = Number(url.split('/').pop());
        return { ok: true, status: 200, json: async () => ({ id, ...body }) };
      }
      if (url.startsWith('/api/data/') && opts.method === 'DELETE') {
        return { ok: true, status: 204, json: async () => null };
      }
      return { ok: false, status: 500, json: async () => ({ error: 'Unexpected' }) };
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(scriptSource.replace(/\nstart\(\);?\s*$/, '\n'), sandbox);

  const getState = expr => vm.runInContext(expr, sandbox);
  const setState = codeStr => vm.runInContext(codeStr, sandbox);
  setState('authenticated = true; loading = false; dataReady = true; S = { v: [], r: [], f: [], d: [] };');

  return { sandbox, makeEl, calls, getState, setState, statusEl };
}

test('vehicle creation with initial compteur seeds fuel context and dynamic year default', async () => {
  const { sandbox, makeEl, getState, setState, statusEl } = createHarness();
  setState('ed = null; vehicleFormOpen = true;');
  const expectedYearEnd = new Date().getFullYear() + '-12-31';
  const vehHtml = sandbox.Veh();
  assert.match(vehHtml, /id="vc"/);
  assert.ok(vehHtml.includes('value="' + expectedYearEnd + '"'));

  makeEl('m', { value: '123-TUN-456' });
  makeEl('t', { value: 'Voiture' });
  makeEl('b', { value: 'CBK' });
  makeEl('c', { value: '' });
  makeEl('st', { value: 'Actif' });
  makeEl('vt', { value: '2026-12-31' });
  makeEl('as', { value: expectedYearEnd });
  makeEl('tx', { value: expectedYearEnd });
  makeEl('ci', { value: '' });
  makeEl('vc', { value: '0' });
  const errEl = makeEl('e');
  await sandbox.sv();
  assert.match(errEl.textContent, /entier supérieur ou égal à 1/);

  makeEl('vc', { value: '45000.5' });
  await sandbox.sv();
  assert.match(errEl.textContent, /entier supérieur ou égal à 1/);

  makeEl('vc', { value: '45000' });
  await sandbox.sv();
  assert.equal(statusEl.textContent, '');
  assert.equal(getState('S.v.length'), 1);
  assert.equal(getState('S.f.length'), 1);
  assert.equal(Number(getState('S.f[0].i1')), 45000);
  const vid = getState('S.v[0].id');
  const ctx = sandbox.fuelContext(vid);
  assert.equal(ctx.isFirst, false);
  assert.equal(Number(ctx.startIdx), 45000);
});

test('fiche preview cards, popups, repair add/edit, and full-page navigation', async () => {
  const { sandbox, makeEl, getState, setState, statusEl } = createHarness();
  setState(`S.v = [{ id: '1', m: '123-TUN-456', t: 'Voiture', b: 'CBK', c: '', st: 'Actif', vt: '2026-12-31', vt0: '', as: '2026-12-31', as0: '', tx: '2026-12-31', tx0: '', ci: '', ci0: '' }]; cur = '1'; tab = 'fiche';`);

  const previewHtml = sandbox.Fiche();
  assert.doesNotMatch(previewHtml, /fiche-form-card/);
  assert.match(previewHtml, /fiche-preview-card/);
  assert.match(previewHtml, /Ajouter une réparation/);
  assert.match(previewHtml, /Ajouter une consommation/);

  // Add repair with N° pièce
  setState('repairFormOpen = true;');
  assert.match(sandbox.Fiche(), /Réparation effectuée/);
  makeEl('rd', { value: '2026-12-09' });
  makeEl('rp', { value: 'Plaquettes' });
  makeEl('rnum', { value: 'N° 4421' });
  makeEl('rm', { value: '120' });
  makeEl('ro', { value: 'RAS' });
  makeEl('e');
  await sandbox.sr();
  assert.equal(statusEl.textContent, '');
  assert.equal(getState('S.r.length'), 1);
  assert.equal(getState('S.r[0].n'), 'N° 4421');

  // Edit existing repair
  const rid = getState('S.r[0].id');
  setState(`edr = ${JSON.stringify(rid)}; repairFormOpen = true;`);
  const editRepairHtml = sandbox.Fiche();
  assert.match(editRepairHtml, /Modifier la réparation/);
  assert.match(editRepairHtml, /value="Plaquettes"/);
  makeEl('rd', { value: '2026-12-10' });
  makeEl('rp', { value: 'Disques' });
  makeEl('rnum', { value: 'N° 5500' });
  makeEl('rm', { value: '250' });
  makeEl('ro', { value: 'OK' });
  await sandbox.sr();
  assert.equal(getState('S.r[0].p'), 'Disques');
  assert.equal(getState('S.r[0].n'), 'N° 5500');
  assert.equal(getState('edr'), null);

  // Full page navigation ignores button clicks and opens on card click
  sandbox.openFicheSection({ target: { closest: sel => sel.includes('button') ? {} : null } }, 'rep');
  assert.equal(getState('ficheSection'), null);
  sandbox.openFicheSection({ target: { closest: () => null } }, 'rep');
  assert.equal(getState('ficheSection'), 'rep');
  assert.match(sandbox.Fiche(), /Retour à la fiche/);
});

test('fuel period starts at second input and keeps index_debut chained on middle deletion', async () => {
  const { sandbox, makeEl, getState, setState } = createHarness();
  const today = getState('todayISO()');
  setState(`
    S.v = [{ id: '1', m: '123-TUN-456', t: 'Voiture', b: 'CBK', c: '', st: 'Actif', vt: '2026-12-31', vt0: '', as: '2026-12-31', as0: '', tx: '2026-12-31', tx0: '', ci: '', ci0: '' }];
    S.f = [{ id: '10', v: '1', mo: ${JSON.stringify(today)}, l: '0', a: '0', i0: '', i1: '45000' }];
    cur = '1'; tab = 'fiche'; fuelFormOpen = true;
  `);
  assert.doesNotMatch(getState('filteredFuel()[0].p'), /→/);

  makeEl('fm', { value: '100' });
  makeEl('fa', { value: '2' });
  const e2El = makeEl('e2');
  makeEl('fc', { value: '45500.5' });
  await sandbox.sf();
  assert.match(e2El.textContent, /entier supérieur ou égal à 1/);

  makeEl('fc', { value: '45500' });
  await sandbox.sf();
  assert.match(getState('filteredFuel()[0].p'), /^\d{2}\/\d{2}\/\d{4} → \d{2}\/\d{2}\/\d{4}$/);
  assert.doesNotMatch(sandbox.Fuel(), /\.000/);

  // Delete middle entry from a 3-row chain and verify next row's index_debut updates to prev row's index_fin
  setState(`
    S.f = [
      { id: '1', v: '1', mo: '2026-12-01', l: '0', a: '0', i0: '', i1: '10000' },
      { id: '2', v: '1', mo: '2026-12-05', l: '40', a: '80', i0: '10000', i1: '10500' },
      { id: '3', v: '1', mo: '2026-12-10', l: '50', a: '100', i0: '10500', i1: '11000' }
    ];
    dl = '2';
  `);
  await sandbox.xr('2', 'f');
  assert.equal(getState('S.f.length'), 2);
  assert.equal(getState("S.f.find(x => x.id === '3').i0"), '10000');
});

test('dashboard KPI cards, status filtering, active-only warnings, ISO dates, and renewal', async () => {
  const { sandbox, makeEl, getState, setState } = createHarness();
  setState(`
    S.v = [
      { id: '1', m: '111-TUN-111', t: 'Voiture', b: 'CBK', c: '', st: 'En panne', vt: '2020-01-01', vt0: '2019-01-01', as: '2027-12-31', as0: '', tx: '2027-12-31', tx0: '', ci: '', ci0: '' },
      { id: '2', m: '222-TUN-222', t: 'Voiture', b: 'CBK', c: '', st: 'Actif', vt: '2020-01-01', vt0: '2019-01-01', as: '2027-12-31', as0: '', tx: '2027-12-31', tx0: '', ci: '', ci0: '' }
    ];
    tab = 'dash'; kp = 'er';
  `);

  const expCard = sandbox.Dash().split('<div class="c" style="display:none">')[0];
  assert.match(expCard, /Expirés<\/span><b>1<\/b>/);
  assert.match(expCard, /222-TUN-222/);
  assert.doesNotMatch(expCard, /111-TUN-111/);

  // Renewal uses only Date fin and clears old start date
  setState("rn = '2|vt';");
  const renewHtml = sandbox.Dash();
  assert.doesNotMatch(renewHtml, /id="rd0"/);
  assert.match(renewHtml, /id="rd1"/);
  makeEl('rd1', { value: '2027-06-30' });
  makeEl('e3');
  await sandbox.rs('2', 'vt');
  assert.equal(getState('S.v[1].vt'), '2027-06-30');
  assert.equal(getState('S.v[1].vt0'), '');

  // Status list export
  setState("kp = 'st:En panne';");
  sandbox.exportStatusVehiclesExcel();
  assert.match(sandbox._lastDownload, /^flotte-vehicules-en-panne-\d{4}-\d{2}-\d{2}\.xlsx$/);

  // Dashboard list icon filter & inline status click
  setState("kp = null; statusFilter = 'En panne';");
  const filteredDash = sandbox.Dash();
  assert.match(filteredDash, /111-TUN-111/);
  assert.doesNotMatch(filteredDash, /222-TUN-222/);
  await sandbox.setVehicleStatus('1', 'Non actif');
  assert.equal(getState('S.v[0].st'), 'Non actif');

  // ISO timestamp normalization
  const isoBadge = sandbox.badge('2026-12-23T23:00:00.000Z', '2025-12-23T23:00:00.000Z');
  assert.doesNotMatch(isoBadge, /NaN|T23:/);
  assert.match(isoBadge, /\d{2}\/\d{2}\/2026/);

  // JSON backup download
  sandbox.downloadBackupJson();
  assert.match(sandbox._lastDownload, /^flotte-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/);
});

test('historique page renders, filters, searches, and exports last modified items', async () => {
  const { sandbox, getState, setState } = createHarness();
  setState(`
    S.v = [{ id: '1', m: '111-TUN-111', t: 'Voiture', b: 'CBK', c: '', st: 'Actif', vt: '', vt0: '', as: '', as0: '', tx: '', tx0: '', ci: '', ci0: '' }];
    H = [
      { id: '2', at: '2026-12-15T08:30:00.000Z', ac: 'Modification', en: 'Véhicule', rid: '1', lb: '111-TUN-111', dt: 'Statut : En panne' },
      { id: '1', at: '2026-12-15T08:15:00.000Z', ac: 'Ajout', en: 'Réparation', rid: '10', lb: '111-TUN-111 · Plaquettes', dt: '2026-12-15 · 120 DT' }
    ];
    tab = 'hist';
  `);
  sandbox.R();
  const navHtml = getState("$('#tabs').innerHTML");
  assert.match(navHtml, /Historique/);

  const histHtml = sandbox.Hist();
  assert.match(histHtml, /Dernières modifications <span class="count-pill">2<\/span>/);
  assert.match(histHtml, /plate-btn/);
  assert.match(histHtml, /Statut : En panne/);

  setState("histFilter = 'Réparation';");
  const repOnly = sandbox.Hist();
  assert.match(repOnly, /count-pill">1</);
  assert.match(repOnly, /Plaquettes/);
  assert.doesNotMatch(repOnly, /Statut : En panne/);

  setState("histFilter = ''; histSearch = 'panne';");
  assert.match(sandbox.Hist(), /count-pill">1</);

  sandbox.exportHistoryExcel();
  assert.match(sandbox._lastDownload, /^historique-modifications-\d{4}-\d{2}-\d{2}\.xlsx$/);

  // Delete single history item (arm + confirm) and clear all history
  setState("histSearch = ''; histFilter = ''; dl = null;");
  await sandbox.xh('2');
  assert.equal(getState('dl'), 'h:2');
  assert.match(sandbox.Hist(), /Confirmer \?/);
  await sandbox.xh('2');
  assert.equal(getState('H.length'), 1);
  assert.equal(getState('dl'), null);

  await sandbox.clearHistory();
  assert.equal(getState('dl'), 'h:all');
  await sandbox.clearHistory();
  assert.equal(getState('H.length'), 0);

  await sandbox.refreshHistory();
});

test('numbered migrations, MVC layers, and user/session schema are configured', () => {
  const migrationFiles = fs.readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort();
  assert.deepEqual(migrationFiles, ['001_initial.sql', '002_server_start_adjustments.sql', '003_app_sessions.sql', '004_users.sql']);
  assert.match(initialMigrationSource, /vehicules_chauffeur_id_idx/);
  assert.match(initialMigrationSource, /reparations_vehicule_id_idx/);
  assert.match(initialMigrationSource, /carburant_vehicule_id_idx/);
  assert.match(initialMigrationSource, /CREATE TABLE IF NOT EXISTS historique/);
  assert.match(compatibilityMigrationSource, /ADD COLUMN IF NOT EXISTS statut/);
  assert.match(compatibilityMigrationSource, /CREATE INDEX IF NOT EXISTS historique_created_at_idx/);
  assert.match(sessionMigrationSource, /CREATE TABLE IF NOT EXISTS "app_sessions"/);
  assert.match(sessionMigrationSource, /"sess" json NOT NULL/);
  assert.match(sessionMigrationSource, /"expire" timestamp\(6\) NOT NULL/);
  assert.match(userMigrationSource, /role TEXT NOT NULL CHECK \(role IN \('admin', 'viewer'\)\)/);
  assert.match(userMigrationSource, /active BOOLEAN NOT NULL DEFAULT TRUE/);
  assert.match(userMigrationSource, /users_email_lower_unique/);
  assert.match(dbInitSource, /schema_migrations/);
  assert.match(dbInitSource, /pg_advisory_xact_lock/);
  assert.match(dbInitSource, /BEGIN/);
  assert.match(dbInitSource, /COMMIT/);
  assert.doesNotMatch(serverSource, /ALTER TABLE|CREATE TABLE IF NOT EXISTS historique/);
  assert.match(databaseModelSource, /types\.setTypeParser\(1082/);
  assert.match(dataValidationSource, /function validateRow/);
  assert.match(dataRoutesSource, /router\.get\('\/historique'/);
  assert.match(dataRoutesSource, /router\.post\('\/:table'/);
  assert.match(historyModelSource, /async function log/);
  assert.match(serverSource, /app\.use\('\/api\/data', dataRoutes\)/);
  assert.match(serverSource, /app\.listen\(port, '127\.0\.0\.1'/);
  assert.match(serverSource, /new PgSessionStore\(\{ pool, tableName: 'app_sessions' \}\)/);
  assert.match(serverSource, /app\.set\('trust proxy', 1\)/);
  assert.match(serverSource, /scriptSrcAttr: \["'unsafe-inline'"\]/);
  assert.match(serverSource, /app\.use\('\/api', apiRateLimit\)/);
  assert.match(serverSource, /app\.use\('\/api\/auth\/login', loginRateLimit\)/);
  assert.match(serverSource, /limit: 600/);
  assert.match(serverSource, /limit: 10/);
  assert.match(serverSource, /express\.json\(\{ limit: '10mb' \}\)/);
  assert.match(serverSource, /ensureBootstrapAdmin/);
  assert.match(dataRoutesSource, /requireAdmin, asyncRoute\(dataController\.createRow\)/);
  assert.match(dataRoutesSource, /requireAdmin, asyncRoute\(dataController\.updateRow\)/);
  assert.match(dataRoutesSource, /requireAdmin, asyncRoute\(dataController\.deleteRow\)/);
  assert.match(authModelSource, /bcrypt\.hash/);
  assert.match(authModelSource, /FROM users/);
  assert.match(userModelSource, /active = TRUE/);
  assert.match(userManagementScriptSource, /create <email> <admin\|viewer>/);
  assert.match(dataRoutesSource, /router\.post\('\/import', requireAdmin, asyncRoute\(dataController\.importData\)\)/);
  assert.match(importModelSource, /await client\.query\('BEGIN'\)/);
  assert.match(importModelSource, /await client\.query\('COMMIT'\)/);
  assert.match(importModelSource, /await client\.query\('ROLLBACK'\)/);
  assert.match(importModelSource, /INSERT INTO historique/);
  assert.match(importModelSource, /validateRow\('vehicules'/);
  assert.match(importModelSource, /validateRow\('reparations'/);
  assert.match(importModelSource, /validateRow\('carburant'/);
});

test('health endpoint checks PostgreSQL and reports unavailable without leaking errors', async () => {
  const originalQuery = pool.query;
  const originalConsoleError = console.error;
  const loggedErrors = [];
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };

  try {
    let queryText;
    pool.query = async query => {
      queryText = query;
      return { rows: [{ '?column?': 1 }] };
    };
    await healthController.check({}, response);
    assert.equal(queryText, 'SELECT 1');
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { status: 'ok', database: 'ok' });

    pool.query = async () => { throw new Error('database connection detail'); };
    console.error = (...args) => loggedErrors.push(args);
    response.statusCode = 200;
    response.body = null;
    await healthController.check({}, response);
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.body, { status: 'error', database: 'unavailable' });
    assert.equal(loggedErrors.length, 1);
  } finally {
    pool.query = originalQuery;
    console.error = originalConsoleError;
  }

  assert.match(healthRoutesSource, /router\.get\('\/'/);
  assert.match(serverSource, /app\.use\('\/api\/health', healthRoutes\)/);
});

test('user login verifies bcrypt hashes and viewers cannot perform writes', async () => {
  const originalFindByEmail = userModel.findActiveByEmail;
  const passwordHash = await bcrypt.hash('test-password', 4);
  userModel.findActiveByEmail = async () => ({
    id: '42',
    password_hash: passwordHash,
    role: 'viewer'
  });

  try {
    assert.deepEqual(await authModel.authenticate('viewer@example.com', 'test-password'), { id: '42', role: 'viewer' });
    assert.equal(await authModel.authenticate('viewer@example.com', 'wrong-password'), null);
  } finally {
    userModel.findActiveByEmail = originalFindByEmail;
  }

  const viewerResponse = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  let viewerNextCalled = false;
  requireAdmin({ session: { role: 'viewer' } }, viewerResponse, () => { viewerNextCalled = true; });
  assert.equal(viewerResponse.statusCode, 403);
  assert.equal(viewerNextCalled, false);

  let adminNextCalled = false;
  requireAdmin({ session: { role: 'admin' } }, viewerResponse, () => { adminNextCalled = true; });
  assert.equal(adminNextCalled, true);
});

test('disabled users cannot continue using existing authenticated sessions', async () => {
  const originalQuery = pool.query;
  const request = { session: { authenticated: true, userId: '42', role: 'admin' } };
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  let nextCalled = false;

  try {
    pool.query = async () => ({ rows: [] });
    await requireAuthentication(request, response, () => { nextCalled = true; });
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalled, false);
  } finally {
    pool.query = originalQuery;
  }
});

test('JSON backups include history and legacy backups use a single import request', async () => {
  const { sandbox, calls, setState } = createHarness();
  setState(`H = [{ id: '7', at: '2026-12-15T08:30:00.000Z', ac: 'Ajout', en: 'Véhicule', rid: '1', lb: '111-TUN-111', dt: '' }];`);

  const backup = JSON.parse(JSON.stringify(sandbox.backupData()));
  assert.equal(backup.historique.length, 1);
  assert.equal(backup.historique[0].action, 'Ajout');
  assert.equal(backup.historique[0].enregistrement_id, '1');

  const imported = await sandbox.importLegacyData({ v: [], r: [], f: [] });
  assert.equal(imported, true);
  const importRequests = calls.filter(call => call.method === 'POST');
  assert.equal(importRequests.length, 1);
  assert.equal(importRequests[0].url, '/api/data/import');
  assert.deepEqual(importRequests[0].body, { v: [], r: [], f: [], d: [], historique: [] });
});

test('failed import rolls back the transaction and releases its database client', async () => {
  const originalConnect = pool.connect;
  const queries = [];
  let released = false;
  pool.connect = async () => ({
    async query(query) {
      queries.push(query.trim());
      if (query === 'BEGIN' || query === 'ROLLBACK') return { rows: [] };
      if (query.startsWith('SELECT id, nom FROM chauffeurs') ||
          query.startsWith('SELECT id, matricule FROM vehicules') ||
          query.startsWith('SELECT id, vehicule_id, date_reparation')) return { rows: [] };
      if (query.startsWith('INSERT INTO chauffeurs')) return { rows: [{ id: '10' }] };
      if (query.startsWith('INSERT INTO vehicules')) throw new Error('simulated database failure');
      throw new Error('Unexpected query in import test');
    },
    release() { released = true; }
  });

  try {
    await assert.rejects(
      importModel.importBackup({
        d: [{ id: '1', n: 'Driver', p: '' }],
        v: [{ id: '1', m: 'ABC-123', c: 'Driver' }],
        r: [],
        f: []
      }),
      /simulated database failure/
    );
    assert.ok(queries.includes('BEGIN'));
    assert.ok(queries.includes('ROLLBACK'));
    assert.ok(!queries.includes('COMMIT'));
    assert.equal(released, true);
  } finally {
    pool.connect = originalConnect;
  }
});

test('import accepts old backups and restores provided history in a transaction', async () => {
  const originalConnect = pool.connect;
  const queries = [];
  const historyValues = [];
  let releases = 0;
  pool.connect = async () => ({
    async query(query, values) {
      queries.push(query.trim());
      if (query === 'BEGIN' || query === 'COMMIT') return { rows: [] };
      if (query.startsWith('SELECT id, nom FROM chauffeurs') ||
          query.startsWith('SELECT id, matricule FROM vehicules') ||
          query.startsWith('SELECT id, vehicule_id, date_reparation')) return { rows: [] };
      if (query.includes('INSERT INTO historique')) {
        historyValues.push(values);
        return { rows: [] };
      }
      throw new Error('Unexpected query in successful import test');
    },
    release() { releases += 1; }
  });

  try {
    await importModel.importBackup({
      v: [],
      r: [],
      f: [],
      historique: [{
        created_at: '2026-12-15T08:30:00.000Z',
        action: 'Ajout',
        entite: 'Véhicule',
        enregistrement_id: '42',
        libelle: '111-TUN-111',
        details: 'Voiture'
      }]
    });
    await importModel.importBackup({ v: [], r: [], f: [] });
    assert.equal(queries.filter(query => query === 'BEGIN').length, 2);
    assert.equal(queries.filter(query => query === 'COMMIT').length, 2);
    assert.equal(historyValues.length, 1);
    assert.deepEqual(historyValues[0], [
      '2026-12-15T08:30:00.000Z',
      'Ajout',
      'Véhicule',
      '42',
      '111-TUN-111',
      'Voiture'
    ]);
    assert.equal(releases, 2);
  } finally {
    pool.connect = originalConnect;
  }
});

test('server validation accepts only real ISO dates and configured vehicle options', () => {
  assert.equal(isValidDate('2024-02-29'), true);
  assert.equal(isValidDate('2000-02-29'), true);
  assert.equal(isValidDate('1900-02-29'), false);
  assert.equal(isValidDate('2025-02-29'), false);
  assert.equal(isValidDate('2025-04-31'), false);
  assert.equal(isValidDate('2025-4-01'), false);
  assert.equal(isValidDate('2025-04-01T00:00:00Z'), false);

  validateRow('vehicules', { type: 'Camion', filiale: 'CBK', visite_fin: '2024-02-29' });
  validateRow('vehicules', { type: null, filiale: null, visite_fin: null });
  assert.throws(() => validateRow('vehicules', { type: 'Autobus' }), /Type de véhicule invalide/);
  assert.throws(() => validateRow('vehicules', { filiale: 'Unknown' }), /Filiale invalide/);
  assert.throws(() => validateRow('vehicules', { assurance_fin: '2025-02-29' }), /YYYY-MM-DD/);
  assert.throws(() => validateRow('reparations', { date_reparation: '2025-05-01T12:00:00Z' }), /YYYY-MM-DD/);
});

test('LAN deployment templates preserve loopback binding and proxy secure cookies', () => {
  assert.match(systemdServiceSource, /WorkingDirectory=\/opt\/gestion-flotte/);
  assert.doesNotMatch(systemdServiceSource, /EnvironmentFile=/);
  assert.match(systemdServiceSource, /ExecStart=\/usr\/bin\/node \/opt\/gestion-flotte\/server\.js/);
  assert.match(nginxConfigSource, /listen 80;/);
  assert.match(nginxConfigSource, /return 301 https:\/\/\$host\$request_uri;/);
  assert.match(nginxConfigSource, /listen 443 ssl;/);
  assert.match(nginxConfigSource, /return 444;/);
  assert.match(nginxConfigSource, /proxy_pass http:\/\/127\.0\.0\.1:3000;/);
  assert.match(nginxConfigSource, /proxy_set_header X-Forwarded-Proto \$scheme;/);
  assert.match(nginxConfigSource, /client_max_body_size 10m;/);
  assert.match(serverSource, /app\.set\('trust proxy', 1\)/);
  assert.match(serverSource, /secure: cookieSecure/);
  assert.match(envExampleSource, /COOKIE_SECURE=false/);
});
