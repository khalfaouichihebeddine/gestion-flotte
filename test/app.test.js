const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');

const scriptSource = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');
const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const databaseModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'database.js'), 'utf8');
const historyModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'history-model.js'), 'utf8');
const userModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'user-model.js'), 'utf8');
const driverModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'driver-model.js'), 'utf8');
const authModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'auth-model.js'), 'utf8');
const driverControllerSource = fs.readFileSync(path.join(__dirname, '..', 'controllers', 'driver-controller.js'), 'utf8');
const adminDriverControllerSource = fs.readFileSync(path.join(__dirname, '..', 'controllers', 'admin-driver-controller.js'), 'utf8');
const importModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'import-model.js'), 'utf8');
const driverFuelModelSource = fs.readFileSync(path.join(__dirname, '..', 'models', 'driver-fuel-model.js'), 'utf8');
const dataValidationSource = fs.readFileSync(path.join(__dirname, '..', 'validation', 'data-validation.js'), 'utf8');
const dataRoutesSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'data-routes.js'), 'utf8');
const driverRoutesSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'driver-routes.js'), 'utf8');
const adminDriverRoutesSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'admin-driver-routes.js'), 'utf8');
const pageRoutesSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'page-routes.js'), 'utf8');
const healthRoutesSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'health-routes.js'), 'utf8');
const migrationsDir = path.join(__dirname, '..', 'migrations');
const userMigrationSource = fs.readFileSync(path.join(migrationsDir, '004_users.sql'), 'utf8');
const driverFuelMigrationSource = fs.readFileSync(path.join(migrationsDir, '005_carburant_saisies.sql'), 'utf8');
const driverRoleMigrationSource = fs.readFileSync(path.join(migrationsDir, '006_driver_role.sql'), 'utf8');
const chauffeurEmailMigrationSource = fs.readFileSync(path.join(migrationsDir, '007_chauffeur_email.sql'), 'utf8');
const loginLockoutMigrationSource = fs.readFileSync(path.join(migrationsDir, '008_login_lockout.sql'), 'utf8');
const driverAccessMigrationSource = fs.readFileSync(path.join(migrationsDir, '009_unique_driver_access.sql'), 'utf8');
const passwordValidationSource = fs.readFileSync(path.join(__dirname, '..', 'validation', 'password-validation.js'), 'utf8');
const userManagementScriptSource = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'manage-user.js'), 'utf8');
const systemdServiceSource = fs.readFileSync(path.join(__dirname, '..', 'deploy', 'systemd', 'gestion-flotte.service'), 'utf8');
const nginxConfigSource = fs.readFileSync(path.join(__dirname, '..', 'deploy', 'nginx', 'gestion-flotte.conf'), 'utf8');
const envExampleSource = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
const dbInitSource = fs.readFileSync(path.join(__dirname, '..', 'db-init.js'), 'utf8');
const { pool } = require('../models/database');
const pageController = require('../controllers/page-controller');
const authController = require('../controllers/auth-controller');
const adminDriverController = require('../controllers/admin-driver-controller');
const importModel = require('../models/import-model');
const driverFuelModel = require('../models/driver-fuel-model');
const bcrypt = require('bcryptjs');
const authModel = require('../models/auth-model');
const userModel = require('../models/user-model');
const healthController = require('../controllers/health-controller');
const requireAuthentication = require('../middleware/require-authentication');
const requireAdmin = require('../middleware/require-admin');
const requireDriver = require('../middleware/require-driver');
const rejectDriver = require('../middleware/reject-driver');
const { sessionMaxAge, ADMIN_SESSION_MAX_AGE, DRIVER_SESSION_MAX_AGE } = require('../middleware/refresh-session-cookie');
const { validateDriverPassword } = require('../validation/password-validation');
const driverModel = require('../models/driver-model');
const driverController = require('../controllers/driver-controller');
const { isValidDate, validateRow } = require('../validation/data-validation');
const initialMigrationSource = fs.readFileSync(path.join(migrationsDir, '001_initial.sql'), 'utf8');
const compatibilityMigrationSource = fs.readFileSync(path.join(migrationsDir, '002_server_start_adjustments.sql'), 'utf8');
const sessionMigrationSource = fs.readFileSync(path.join(migrationsDir, '003_app_sessions.sql'), 'utf8');
const vehicleFuelPriceMigrationSource = fs.readFileSync(path.join(migrationsDir, '010_vehicle_fuel_price.sql'), 'utf8');
const nullableFuelPriceMigrationSource = fs.readFileSync(path.join(migrationsDir, '011_nullable_fuel_price.sql'), 'utf8');

function createDriverFuelDbMock(options = {}) {
  const state = {
    entries: [],
    fuel: options.fuel ? [{
      vehicule_id: '7',
      litres: null,
      montant: null,
      index_debut: null,
      ...options.fuel
    }] : [],
    history: [],
    nextEntryId: 1,
    nextFuelId: 1
  };
  const queries = [];
  let snapshot = null;
  let releases = 0;
  let failOn = options.failOn || null;

  const poolStub = {
    async connect() {
      return {
        async query(query, values = []) {
          const sql = query.trim();
          queries.push({ sql, values });
          if (failOn && sql.startsWith(failOn)) throw new Error('simulated driver fuel failure');
          if (sql === 'BEGIN') {
            snapshot = {
              entries: state.entries.map(entry => ({ ...entry })),
              fuel: state.fuel.map(row => ({ ...row })),
              history: state.history.map(row => ({ ...row }))
            };
            return { rows: [] };
          }
          if (sql === 'COMMIT') return { rows: [] };
          if (sql === 'ROLLBACK') {
            if (snapshot) {
              state.entries = snapshot.entries;
              state.fuel = snapshot.fuel;
              state.history = snapshot.history;
            }
            return { rows: [] };
          }
          if (sql.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
          if (sql.includes('FROM carburant_saisies WHERE client_uuid')) {
            return { rows: state.entries.filter(entry => entry.client_uuid === values[0]) };
          }
          if (sql.startsWith('SELECT id, matricule, statut, prix_litre FROM vehicules')) {
            return { rows: options.vehicle === null ? [] : [options.vehicle || { id: '7', matricule: 'ABC-123', statut: 'Actif', prix_litre: '2.000' }] };
          }
          if (sql.startsWith('SELECT index_fin FROM carburant')) {
            const latest = sql.includes('id <> $2')
              ? state.fuel.filter(row => row.id !== values[1] && row.index_fin != null &&
                (String(row.mois).slice(0, 7) < values[2] ||
                 (String(row.mois).slice(0, 7) === values[2] && Number(row.id) < Number(values[1]))))
                .sort((a, b) => String(b.mois).localeCompare(String(a.mois)) || Number(b.id) - Number(a.id))[0]
              : state.fuel.filter(row => row.index_fin != null)
                .sort((a, b) => String(b.mois).localeCompare(String(a.mois)) || Number(b.id) - Number(a.id))[0];
            return { rows: latest ? [{ index_fin: latest.index_fin }] : [] };
          }
          if (sql.startsWith('SELECT id, mois, litres, montant, index_debut, index_fin FROM carburant')) {
            const month = values[1];
            const monthly = state.fuel.filter(row => row.vehicule_id === values[0] && String(row.mois).slice(0, 7) === month)
              .sort((a, b) => String(b.mois).localeCompare(String(a.mois)) || Number(b.id) - Number(a.id))[0];
            return { rows: monthly ? [{ ...monthly }] : [] };
          }
          if (sql.startsWith('INSERT INTO carburant_saisies')) {
            const entryIndex = state.nextEntryId++;
            const entry = {
              id: String(entryIndex),
              vehicule_id: values[0],
              user_id: values[1],
              montant: String(values[2]),
              prix_litre: values[3] == null ? null : Number(values[3]).toFixed(3),
              litres: values[4] == null ? null : String(values[4]),
              compteur: values[5],
              saisi_le: new Date('2026-12-17T10:00:0' + (entryIndex - 1) + '.000Z'),
              client_uuid: values[6],
              note: values[7],
              event_key: '2026-12-17T10:00:0' + (entryIndex - 1) + '.000000Z'
            };
            state.entries.push(entry);
            return { rows: [entry] };
          }
          if (sql.startsWith('UPDATE carburant SET litres = COALESCE')) {
            const [litres, amount, indexStart, odometer, id] = values;
            const fuel = state.fuel.find(row => row.id === id);
            fuel.litres = Number(fuel.litres || 0) + Number(litres);
            fuel.montant = Number(fuel.montant || 0) + Number(amount);
            fuel.index_debut = fuel.index_debut == null ? indexStart : fuel.index_debut;
            fuel.index_fin = Math.max(Number(fuel.index_fin || 0), Number(odometer));
            return { rows: [{ id: fuel.id }] };
          }
          if (sql.startsWith('INSERT INTO carburant ')) {
            const fuel = {
              id: String(state.nextFuelId++),
              vehicule_id: values[0],
              mois: values[1],
              litres: values[2],
              montant: values[3],
              index_debut: values[4],
              index_fin: values[5]
            };
            state.fuel.push(fuel);
            return { rows: [{ id: fuel.id }] };
          }
          if (sql.startsWith('INSERT INTO historique')) {
            const history = {
              action: values[0],
              entite: values[1],
              enregistrement_id: values[2],
              libelle: values[3],
              details: values[4]
            };
            state.history.push(history);
            return { rows: [] };
          }
          throw new Error('Unexpected query in driver fuel test: ' + sql);
        },
        release() { releases += 1; }
      };
    }
  };

  return {
    poolStub,
    state,
    queries,
    get releases() { return releases; },
    set failOn(value) { failOn = value; }
  };
}

function createHarness() {
  const elements = new Map();
  const calls = [];
  const localStorageWrites = [];
  let nextId = 100;
  let authRole = 'admin';
  let assignedLocation = null;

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
    localStorage: { getItem: () => null, setItem(key, value) { localStorageWrites.push([key, value]); } },
    document: doc,
    window: {
      innerWidth: 1280, innerHeight: 720, location: { origin: 'https://fleet.test' },
      crypto: { getRandomValues(values) { values[0] = 0; values[1] = 1; values[2] = 0x1234; return values; } },
      addEventListener() {}
    },
    scrollTo() {},
    fetch: async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method: opts.method || 'GET', body });
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ authenticated: true, role: authRole, userId: authRole === 'driver' ? '42' : undefined })
        };
      }
      if (url === '/api/auth/login') {
        return { ok: true, status: 200, json: async () => ({ authenticated: true, role: authRole }) };
      }
      if (url === '/api/admin/chauffeurs/access' && (!opts.method || opts.method === 'GET')) {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url.startsWith('/api/admin/chauffeurs/') && opts.method === 'POST') {
        if (url.endsWith('/disable')) return { ok: true, status: 204, json: async () => null };
        const email = body.email || 'ali@example.com';
        return { ok: true, status: url.endsWith('/access') ? 201 : 200, json: async () => ({ email, password: body.password, active: true }) };
      }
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

  sandbox.window.location.assign = path => { assignedLocation = path; };
  return {
    sandbox,
    makeEl,
    calls,
    getState,
    setState,
    statusEl,
    localStorageWrites,
    setAuthRole(role) { authRole = role; },
    getAssignedLocation() { return assignedLocation; }
  };
}

test('role-based login opens the matching dashboard on the same host', async () => {
  const driverApp = createHarness();
  driverApp.setState('authenticated = false; loading = false;');
  driverApp.setAuthRole('driver');
  driverApp.makeEl('loginEmail', { value: 'driver@example.com' });
  driverApp.makeEl('loginPassword', { value: 'password' });
  await driverApp.sandbox.login({ preventDefault() {} });
  assert.equal(driverApp.getAssignedLocation(), '/saisie/');

  const existingDriverApp = createHarness();
  existingDriverApp.setAuthRole('driver');
  await existingDriverApp.sandbox.start();
  assert.equal(existingDriverApp.getAssignedLocation(), '/saisie/');

  const adminApp = createHarness();
  adminApp.setState('authenticated = false; loading = false;');
  adminApp.setAuthRole('admin');
  adminApp.makeEl('loginEmail', { value: 'admin@example.com' });
  adminApp.makeEl('loginPassword', { value: 'password' });
  await adminApp.sandbox.login({ preventDefault() {} });
  assert.equal(adminApp.getAssignedLocation(), null);
  assert.equal(adminApp.getState('currentRole'), 'admin');
  assert.equal(adminApp.getState('authenticated'), true);
});

test('an authenticated driver visiting the root is redirected to the driver dashboard', () => {
  let redirectPath = null;
  pageController.index({ session: { role: 'driver' } }, {
    redirect(pathname) { redirectPath = pathname; }
  });
  assert.equal(redirectPath, '/saisie/');
});

test('vehicle creation omits initial compteur and fuel price from add-vehicle form', async () => {
  const { sandbox, makeEl, getState, setState, statusEl, calls } = createHarness();
  setState('ed = null; vehicleFormOpen = true;');
  const expectedYearEnd = new Date().getFullYear() + '-12-31';
  const vehHtml = sandbox.Veh();
  assert.doesNotMatch(vehHtml, /id="vc"/);
  assert.doesNotMatch(vehHtml, /id="vfp"/);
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
  makeEl('e');
  await sandbox.sv();
  assert.equal(statusEl.textContent, '');
  assert.equal(getState('S.v.length'), 1);
  assert.equal(getState('S.f.length'), 0);
  const vehicleSave = calls.find(call => call.url === '/api/data/vehicules' && call.method === 'POST');
  assert.equal(Object.prototype.hasOwnProperty.call(vehicleSave.body, 'prix_litre'), false);
});

test('admin can set prix par litre directly on the fiche vehicule table', async () => {
  const { sandbox, makeEl, getState, setState, statusEl, calls } = createHarness();
  setState(`
    currentRole = 'admin';
    S.v = [{ id: '7', m: 'ABC-123', t: 'Voiture', b: 'CBK', c: '', st: 'Actif', vt: '', vt0: '', as: '', as0: '', tx: '', tx0: '', ci: '', ci0: '', pl: '' }];
    S.f = [{ id: '18', v: '7', mo: '2026-12-01', l: '0', a: '100', i0: '10000', i1: '10500' }];
    cur = '7';
    tab = 'fiche';
  `);

  const fuelHtml = sandbox.Fuel(true);
  assert.match(fuelHtml, /id="fp-18"/);
  assert.match(fuelHtml, /id="vehFuelPrice"/);

  makeEl('fp-18', { value: '2.500' });
  await sandbox.saveFuelRowPrice('18');
  assert.equal(statusEl.textContent, '');
  assert.equal(Number(getState('S.f[0].l')), 40);
  assert.equal(getState('S.v[0].pl'), '2.5');
  const fuelUpdate = calls.find(call => call.url === '/api/data/carburant/18' && call.method === 'PUT');
  assert.deepEqual(fuelUpdate.body, { litres: 40 });
  const vehicleUpdate = calls.find(call => call.url === '/api/data/vehicules/7' && call.method === 'PUT');
  assert.deepEqual(vehicleUpdate.body, { prix_litre: 2.5 });

  const updatedHtml = sandbox.Fuel(true);
  assert.match(updatedHtml, /40,00/);
  assert.match(updatedHtml, /2,50/);
  assert.match(updatedHtml, /8,00/);

  makeEl('vehFuelPrice', { value: '2.800' });
  await sandbox.saveVehicleFuelPrice();
  assert.equal(statusEl.textContent, '');
  assert.equal(getState('S.v[0].pl'), '2.8');
});

test('fiche preview cards, popups, repair add/edit, and full-page navigation', async () => {
  const { sandbox, makeEl, getState, setState, statusEl } = createHarness();
  setState(`S.v = [{ id: '1', m: '123-TUN-456', t: 'Voiture', b: 'CBK', c: '', st: 'Actif', vt: '2026-12-31', vt0: '', as: '2026-12-31', as0: '', tx: '2026-12-31', tx0: '', ci: '', ci0: '' }]; cur = '1'; tab = 'fiche';`);

  const previewHtml = sandbox.Fiche();
  assert.doesNotMatch(previewHtml, /fiche-form-card/);
  assert.match(previewHtml, /fiche-preview-card/);
  assert.match(previewHtml, /Ajouter une réparation/);
  assert.match(previewHtml, /Ajouter une consommation/);
  assert.ok(previewHtml.indexOf('Suivi consommation') < previewHtml.indexOf('Historique'));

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

test('fuel view accepts montant on first entry, computes period between submissions, filters by month, and keeps index_debut chained on middle deletion', async () => {
  const { sandbox, makeEl, getState, setState } = createHarness();
  setState(`
    S.v = [{ id: '1', m: '123-TUN-456', t: 'Voiture', b: 'CBK', c: '', st: 'Actif', vt: '2026-12-31', vt0: '', as: '2026-12-31', as0: '', tx: '2026-12-31', tx0: '', ci: '', ci0: '' }];
    S.f = [];
    cur = '1'; tab = 'fiche'; fuelFormOpen = true;
  `);

  const firstDialogHtml = sandbox.Fuel();
  assert.match(firstDialogHtml, /id="fmo"/);
  assert.match(firstDialogHtml, /id="fm"/);
  assert.match(firstDialogHtml, /id="fa"/);
  assert.match(firstDialogHtml, /id="fc"/);
  assert.match(firstDialogHtml, /id="fuelMonthFilter"/);

  makeEl('fmo', { value: '2026-12' });
  makeEl('fm', { value: '100' });
  makeEl('fa', { value: '2' });
  const e2El = makeEl('e2');
  makeEl('fc', { value: '45500.5' });
  await sandbox.sf();
  assert.match(e2El.textContent, /entier supérieur ou égal à 1/);

  makeEl('fc', { value: '45500' });
  await sandbox.sf();
  assert.equal(getState('filteredFuel()[0].m'), '12/2026');
  const tableHtml = sandbox.Fuel();
  assert.match(tableHtml, /<th>Mois<\/th>/);
  assert.match(tableHtml, /<th>Période<\/th>/);
  assert.doesNotMatch(tableHtml, /\.000/);

  // Period between first submission and next submission uses first submission's montant/litres and compteur diff
  setState(`
    S.f = [
      { id: '1', v: '1', mo: '2026-11-28T08:00:00Z', l: '50', a: '100', i0: '', i1: '10000' },
      { id: '2', v: '1', mo: '2026-12-05T09:00:00Z', l: '40', a: '80', i0: '10000', i1: '10500' },
      { id: '3', v: '1', mo: '2026-12-20T10:00:00Z', l: '60', a: '120', i0: '10500', i1: '11200' }
    ];
    fMonth = '';
  `);
  const periods = JSON.parse(JSON.stringify(getState('filteredFuel()')));
  assert.equal(periods.length, 3);
  // Latest submission (id 3): no next submission yet
  assert.equal(periods[0].x.id, '3');
  assert.equal(periods[0].p, '20/12/2026');
  assert.equal(periods[0].km, null);
  assert.equal(periods[0].i1, '11200');
  // Period 2 -> 3: uses submission 2's 40 L / 80 DT and diff 11200 - 10500 = 700 km -> 5.71 L/100
  assert.equal(periods[1].x.id, '2');
  assert.equal(periods[1].p, '05/12/2026 → 20/12/2026');
  assert.equal(periods[1].i0, '10500');
  assert.equal(periods[1].i1, '11200');
  assert.equal(periods[1].km, 700);
  // Period 1 -> 2: uses submission 1's 50 L / 100 DT and diff 10500 - 10000 = 500 km -> 10.00 L/100
  assert.equal(periods[2].x.id, '1');
  assert.equal(periods[2].p, '28/11/2026 → 05/12/2026');
  assert.equal(periods[2].i0, '10000');
  assert.equal(periods[2].i1, '10500');
  assert.equal(periods[2].km, 500);
  const fullHtml = sandbox.Fuel(true);
  assert.match(fullHtml, /10,00/);
  assert.match(fullHtml, /5,71/);

  // Month filter selects matching month only
  setState(`fMonth = '2026-12';`);
  assert.equal(getState('filteredFuel().length'), 2);
  setState(`fMonth = '2026-11';`);
  assert.equal(getState('filteredFuel().length'), 1);
  assert.equal(getState('filteredFuel()[0].m'), '11/2026');
  assert.equal(getState('filteredFuel()[0].p'), '28/11/2026 → 05/12/2026');
  setState(`fMonth = ''; dl = '2';`);

  // Delete middle entry from a 3-row chain and verify next row's index_debut updates to prev row's index_fin
  await sandbox.xr('2', 'f');
  assert.equal(getState('S.f.length'), 2);
  assert.equal(getState("S.f.find(x => x.id === '3').i0"), '10000');
  assert.equal(getState('filteredFuel()[1].p'), '28/11/2026 → 20/12/2026');
  assert.equal(getState('filteredFuel()[1].km'), 1200);
});

test('admin fuel view calculates consumption from merged monthly totals', () => {
  const { sandbox, setState } = createHarness();
  setState(`
    S.v = [{ id: '7', m: 'ABC-123', t: 'Camion', b: 'CBK', c: '', st: 'Actif' }];
    S.f = [{ id: '18', v: '7', mo: '2026-12-01', l: '85', a: '170', i0: '11000', i1: '14000' }];
    cur = '7';
  `);
  const html = sandbox.Fuel(true);
  assert.match(html, /85,00/);
  assert.match(html, /2,83/);
});

test('chauffeur email is editable, visible, and included in contact exports only', () => {
  const { sandbox, setState } = createHarness();
  setState(`S.d = [{ id: '7', n: 'Ali Ben Salem', p: '55512345', email: 'ali@example.com' }]; S.v = []; edd = '7'; driverFormOpen = true;`);
  const html = sandbox.Drv();
  assert.match(html, /id="de" type="email"/);
  assert.match(html, /<th>E-mail<\/th>/);
  assert.match(html, /mailto:ali@example\.com/);

  setState('downloadXlsx = function(filename, sheetName, rows) { window.exportRows = rows; };');
  sandbox.exportDriversExcel();
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.window.exportRows[0])), ['Nom', 'Téléphone', 'E-mail', 'Véhicule(s)']);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.window.exportRows[1])), ['Ali Ben Salem', '55512345', 'ali@example.com', '']);

  const backup = JSON.parse(JSON.stringify(sandbox.backupData()));
  assert.equal(backup.d[0].email, 'ali@example.com');
  assert.doesNotMatch(JSON.stringify(backup), /password|password_hash/i);
});

test('chauffeur access controls are admin-only and password generation avoids ambiguous characters', () => {
  const { sandbox, makeEl, setState } = createHarness();
  setState(`currentRole = 'viewer'; S.d = [{ id: '7', n: 'Ali Ben Salem', p: '55512345', email: 'ali@example.com' }];`);
  assert.doesNotMatch(sandbox.Drv(), /Créer l’accès|Réinitialiser le mot de passe|Désactiver/);

  setState(`currentRole = 'admin'; driverAccess = [{ chauffeur_id: '7', email: 'ali@example.com', active: true }];`);
  assert.match(sandbox.Drv(), /Réinitialiser le mot de passe/);
  setState(`driverAccess = []; accessChauffeurId = '7'; accessFormAction = 'create';`);
  const passwordInput = makeEl('accessPassword', { value: '' });
  const adminHtml = sandbox.Drv();
  assert.match(adminHtml, /Créer l’accès/);

  sandbox.generateDriverPassword();
  const generated = passwordInput.value;
  assert.match(generated, /^[A-Za-z]+[2-9]{3}$/);
  assert.doesNotMatch(generated, /[01ilo]/i);
  assert.equal(sandbox.driverPasswordStrength('12345678'), 'Trop courant : choisissez un autre mot de passe.');
  assert.equal(sandbox.driverPasswordStrength('short'), 'Faible · 8 caractères minimum.');
  assert.equal(sandbox.driverPasswordStrength('StrongPassword42'), 'Fort');
});

test('chauffeur credential response is shown once, without persistence or export leakage', async () => {
  const { sandbox, makeEl, calls, getState, setState, localStorageWrites } = createHarness();
  setState(`currentRole = 'admin'; tab = 'drv'; S.d = [{ id: '7', n: 'Ali Ben Salem', p: '+216 55 512 345', email: '' }]; accessChauffeurId = '7'; accessFormAction = 'create';`);
  makeEl('accessPassword', { value: 'StrongPassword42' });
  makeEl('accessEmail', { value: 'ali@example.com' });
  await sandbox.saveDriverAccess({ preventDefault() {} });

  const request = calls.find(call => call.url === '/api/admin/chauffeurs/7/access');
  assert.deepEqual(request.body, { email: 'ali@example.com', password: 'StrongPassword42' });
  assert.equal(getState('credentialCard.email'), 'ali@example.com');
  assert.equal(getState('credentialCard.password'), 'StrongPassword42');
  const modal = sandbox.Drv();
  assert.match(modal, /Accès chauffeur créé/);
  assert.match(modal, /Ce mot de passe ne sera plus affichable\. Utilisez Réinitialiser pour en définir un nouveau\./);
  assert.match(modal, /https:\/\/fleet\.test\/saisie\//);
  assert.match(modal, /https:\/\/wa\.me\/21655512345/);
  assert.doesNotMatch(modal, /wa\.me\/[^"]*\?/);
  assert.ok(localStorageWrites.every(([, value]) => !value.includes('StrongPassword42')));

  setState('downloadXlsx = function(filename, sheetName, rows) { window.exportRows = rows; };');
  sandbox.exportDriversExcel();
  assert.doesNotMatch(JSON.stringify(sandbox.window.exportRows), /StrongPassword42/);
  const backup = JSON.stringify(sandbox.backupData());
  assert.doesNotMatch(backup, /StrongPassword42/);
  setState('closeCredentialCard();');
  assert.equal(getState('credentialCard'), null);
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
  assert.deepEqual(migrationFiles, [
    '001_initial.sql',
    '002_server_start_adjustments.sql',
    '003_app_sessions.sql',
    '004_users.sql',
    '005_carburant_saisies.sql',
    '006_driver_role.sql',
    '007_chauffeur_email.sql',
    '008_login_lockout.sql',
    '009_unique_driver_access.sql',
    '010_vehicle_fuel_price.sql',
    '011_nullable_fuel_price.sql'
  ]);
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
  assert.match(driverFuelMigrationSource, /vehicule_id BIGINT NOT NULL REFERENCES vehicules\(id\) ON DELETE CASCADE/);
  assert.match(driverFuelMigrationSource, /user_id BIGINT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(driverFuelMigrationSource, /montant NUMERIC\(12, 3\) NOT NULL CHECK \(montant > 0 AND montant <= 2000\)/);
  assert.match(driverFuelMigrationSource, /compteur INTEGER NOT NULL CHECK \(compteur >= 1\)/);
  assert.match(driverFuelMigrationSource, /client_uuid UUID NOT NULL UNIQUE/);
  assert.match(vehicleFuelPriceMigrationSource, /ADD COLUMN IF NOT EXISTS prix_litre NUMERIC\(12, 3\)/);
  assert.match(nullableFuelPriceMigrationSource, /ALTER COLUMN prix_litre DROP NOT NULL/);
  assert.match(nullableFuelPriceMigrationSource, /ALTER COLUMN litres DROP NOT NULL/);
  assert.match(driverRoleMigrationSource, /CHECK \(role IN \('admin', 'viewer', 'driver'\)\)/);
  assert.match(driverRoleMigrationSource, /chauffeur_id BIGINT REFERENCES chauffeurs\(id\) ON DELETE SET NULL/);
  assert.match(chauffeurEmailMigrationSource, /ADD COLUMN IF NOT EXISTS email TEXT/);
  assert.match(chauffeurEmailMigrationSource, /chauffeurs_email_lower_unique/);
  assert.match(loginLockoutMigrationSource, /failed_login_attempts INTEGER NOT NULL DEFAULT 0/);
  assert.match(loginLockoutMigrationSource, /locked_until TIMESTAMPTZ/);
  assert.match(driverAccessMigrationSource, /users_driver_chauffeur_unique/);
  assert.match(chauffeurEmailMigrationSource, /ADD COLUMN IF NOT EXISTS email TEXT/);
  assert.match(chauffeurEmailMigrationSource, /chauffeurs_email_lower_unique/);
  assert.match(driverFuelModelSource, /pg_advisory_xact_lock/);
  assert.match(driverFuelModelSource, /FOR UPDATE/);
  assert.match(driverFuelModelSource, /INSERT INTO historique/);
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
  assert.match(serverSource, /new PgSessionStore\(\{ pool, tableName: 'app_sessions', pruneSessionInterval: 15 \* 60 \}\)/);
  assert.match(serverSource, /pruneSessionInterval: 15 \* 60/);
  assert.match(serverSource, /rolling: true/);
  assert.match(serverSource, /app\.use\(refreshSessionCookie\)/);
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
  assert.match(authModelSource, /recordFailedLogin/);
  assert.match(authModelSource, /resetLoginFailures/);
  assert.match(userModelSource, /active = TRUE/);
  assert.match(userManagementScriptSource, /create <email> <admin\|viewer\|driver>/);
  assert.match(dataRoutesSource, /router\.post\('\/import', requireAdmin, asyncRoute\(dataController\.importData\)\)/);
  assert.match(dataRoutesSource, /router\.use\(rejectDriver\)/);
  assert.match(driverRoutesSource, /router\.use\(requireDriver\)/);
  assert.match(driverRoutesSource, /router\.get\('\/vehicles'/);
  assert.match(driverRoutesSource, /router\.get\('\/vehicles\/:id\/odometer'/);
  assert.match(driverRoutesSource, /router\.get\('\/fuel'/);
  assert.match(driverRoutesSource, /router\.post\('\/fuel'/);
  assert.doesNotMatch(pageRoutesSource, /router\.use\(rejectDriver\)/);
  assert.match(pageRoutesSource, /router\.get\('\/script\.js', rejectDriver, pageController\.script\)/);
  assert.match(pageRoutesSource, /router\.get\('\/style\.css', rejectDriver, pageController\.style\)/);
  assert.match(serverSource, /app\.use\('\/api\/driver', driverRoutes\)/);
  assert.match(serverSource, /app\.use\('\/api\/admin', adminDriverRoutes\)/);
  assert.match(adminDriverRoutesSource, /router\.use\(requireAdmin\)/);
  assert.match(adminDriverRoutesSource, /Cache-Control', 'no-store'/);
  assert.match(adminDriverRoutesSource, /router\.get\('\/chauffeurs\/access'/);
  assert.match(adminDriverRoutesSource, /router\.post\('\/chauffeurs\/:id\/access'/);
  assert.match(adminDriverRoutesSource, /router\.post\('\/chauffeurs\/:id\/access\/reset'/);
  assert.match(adminDriverRoutesSource, /router\.post\('\/chauffeurs\/:id\/access\/disable'/);
  assert.match(adminDriverRoutesSource, /router\.post\('\/chauffeurs\/:id\/access\/enable'/);
  assert.doesNotMatch(adminDriverControllerSource, /historyModel|historique/);
  assert.match(passwordValidationSource, /12345678/);
  assert.match(passwordValidationSource, /azerty123/);
  assert.match(userManagementScriptSource, /create <email> <admin\|viewer\|driver> \[chauffeur name\]/);
  assert.match(userManagementScriptSource, /findChauffeurIdByName/);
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

test('user login verifies bcrypt hashes and locks accounts after ten failures', async () => {
  const originalFindByEmail = userModel.findActiveByEmail;
  const originalRecordFailure = userModel.recordFailedLogin;
  const originalResetFailures = userModel.resetLoginFailures;
  const passwordHash = await bcrypt.hash('test-password', 4);
  let failedAttempts = 0;
  let lockedUntil = null;
  userModel.findActiveByEmail = async () => ({
    id: '42',
    password_hash: passwordHash,
    role: 'viewer',
    locked_until: lockedUntil
  });
  userModel.recordFailedLogin = async () => {
    failedAttempts += 1;
    if (failedAttempts >= 10) lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
  };
  userModel.resetLoginFailures = async () => {
    failedAttempts = 0;
    lockedUntil = null;
    return { rowCount: 1 };
  };

  try {
    assert.deepEqual(await authModel.authenticate('viewer@example.com', 'test-password'), { id: '42', role: 'viewer' });
    for (let attempt = 0; attempt < 10; attempt += 1) {
      assert.equal(await authModel.authenticate('viewer@example.com', 'wrong-password'), null);
    }
    assert.equal(failedAttempts, 10);
    assert.ok(lockedUntil > new Date());
    assert.equal(await authModel.authenticate('viewer@example.com', 'test-password'), null);
    assert.equal(failedAttempts, 10);
  } finally {
    userModel.findActiveByEmail = originalFindByEmail;
    userModel.recordFailedLogin = originalRecordFailure;
    userModel.resetLoginFailures = originalResetFailures;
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

  viewerResponse.statusCode = 200;
  let driverNextCalled = false;
  requireAdmin({ session: { role: 'driver' } }, viewerResponse, () => { driverNextCalled = true; });
  assert.equal(viewerResponse.statusCode, 403);
  assert.equal(driverNextCalled, false);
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

test('disabling and resetting a driver revoke every stored session transactionally', async () => {
  const originalConnect = pool.connect;
  const originalQuery = pool.query;
  const sessions = new Map([
    ['52', ['sid-a', 'sid-b']],
    ['53', ['sid-c']]
  ]);
  const transactions = [];
  pool.connect = async () => ({
    async query(sql, values = []) {
      const query = sql.trim();
      transactions.push({ query, values });
      if (query === 'BEGIN' || query === 'COMMIT' || query.startsWith('SELECT pg_advisory_xact_lock')) {
        return { rows: [] };
      }
      if (query.startsWith('SELECT id, email, role, active FROM users WHERE LOWER(email)')) {
        return { rows: [{ id: '52', email: 'driver@example.com', role: 'driver', active: true }] };
      }
      if (query.startsWith('SELECT users.id, users.role, users.active, chauffeurs.email')) {
        return { rows: [{ id: '52', email: 'driver@example.com', role: 'driver', active: true }] };
      }
      if (query.startsWith('UPDATE users SET active = FALSE')) {
        return { rows: [{ id: '52', email: 'driver@example.com', role: 'driver', active: false }] };
      }
      if (query.startsWith('UPDATE users SET email = $1, password_hash')) {
        return { rows: [{ id: '52', email: 'driver@example.com', role: 'driver', active: true }] };
      }
      if (query.startsWith('DELETE FROM "app_sessions"')) {
        const userId = values[0];
        const deleted = sessions.get(userId) || [];
        sessions.delete(userId);
        return { rows: deleted.map(sid => ({ sid })), rowCount: deleted.length };
      }
      if (query === 'ROLLBACK') return { rows: [] };
      throw new Error('Unexpected user-management query: ' + query);
    },
    release() {}
  });
  pool.query = async () => ({ rows: [] });

  try {
    const disabled = await userModel.disable('driver@example.com');
    assert.equal(disabled.active, false);
    assert.equal(Object.prototype.hasOwnProperty.call(disabled, 'password_hash'), false);
    assert.equal(sessions.has('52'), false);
    assert.equal(sessions.has('53'), true);

    transactions.length = 0;
    sessions.set('52', ['sid-reset-a', 'sid-reset-b']);
    const reset = await userModel.resetDriverPassword('8', 'bcrypt-hash-value');
    assert.equal(reset.active, true);
    assert.equal(Object.prototype.hasOwnProperty.call(reset, 'password_hash'), false);
    assert.equal(sessions.has('52'), false);
    const resetSessionResponse = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };
    let resetNextCalled = false;
    await requireAuthentication(
      { session: { authenticated: false } },
      resetSessionResponse,
      () => { resetNextCalled = true; }
    );
    assert.equal(resetSessionResponse.statusCode, 401);
    assert.equal(resetNextCalled, false);
    const sessionDelete = transactions.find(item => item.query.startsWith('DELETE FROM "app_sessions"'));
    assert.deepEqual(sessionDelete.values, ['52']);
    assert.ok(transactions.findIndex(item => item.query.startsWith('DELETE FROM "app_sessions"')) <
      transactions.findIndex(item => item.query === 'COMMIT'));

    const response = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };
    let nextCalled = false;
    await requireAuthentication(
      { session: { authenticated: true, userId: '52' } },
      response,
      () => { nextCalled = true; }
    );
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalled, false);
  } finally {
    pool.connect = originalConnect;
    pool.query = originalQuery;
  }
});

test('failed login counter and 15-minute lockout are updated atomically per account', async () => {
  const originalQuery = pool.query;
  let captured;
  pool.query = async (sql, values) => {
    captured = { sql, values };
    return { rowCount: 1 };
  };
  try {
    await userModel.recordFailedLogin('52');
    assert.equal(captured.values[0], '52');
    assert.match(captured.sql, /failed_login_attempts \+ 1/);
    assert.match(captured.sql, />= 10/);
    assert.match(captured.sql, /INTERVAL '15 minutes'/);
    assert.match(captured.sql, /locked_until IS NULL OR locked_until <= NOW\(\)/);
  } finally {
    pool.query = originalQuery;
  }
});

test('driver passwords enforce length, common-password blocks, and bcrypt input limits', () => {
  assert.equal(validateDriverPassword('SableNuage274'), 'SableNuage274');
  assert.throws(() => validateDriverPassword('short7'), /au moins 8 caractères/);
  assert.throws(() => validateDriverPassword('12345678'), /trop courant/);
  assert.throws(() => validateDriverPassword('Password'), /trop courant/);
  assert.throws(() => validateDriverPassword('azerty123'), /trop courant/);
  assert.throws(() => validateDriverPassword('x'.repeat(73)), /72 octets/);
  assert.throws(() => validateDriverPassword('é'.repeat(37)), /72 octets/);
});

test('driver account creation links the chauffeur email and disable revokes its sessions', async () => {
  const originalConnect = pool.connect;
  const queries = [];
  let sessionDeletionValues;
  pool.connect = async () => ({
    async query(sql, values = []) {
      const query = sql.trim();
      queries.push({ query, values });
      if (query === 'BEGIN' || query === 'COMMIT') return { rows: [] };
      if (query.startsWith('SELECT id FROM chauffeurs')) return { rows: [{ id: '8' }] };
      if (query.startsWith("SELECT id, active FROM users WHERE chauffeur_id")) return { rows: [] };
      if (query.startsWith('UPDATE chauffeurs SET email')) return { rows: [] };
      if (query.startsWith('INSERT INTO users')) {
        return { rows: [{ id: '52', email: values[0], role: 'driver', active: true, chauffeur_id: values[2] }] };
      }
      if (query.startsWith("SELECT id FROM users WHERE chauffeur_id")) return { rows: [{ id: '52' }] };
      if (query.startsWith('UPDATE users SET active = FALSE')) return { rows: [] };
      if (query.startsWith('UPDATE users SET active = TRUE')) {
        return { rows: [{ id: '52', email: 'driver@example.com', role: 'driver', active: true }] };
      }
      if (query.startsWith('DELETE FROM "app_sessions"')) {
        sessionDeletionValues = values;
        return { rows: [], rowCount: 2 };
      }
      if (query === 'ROLLBACK') return { rows: [] };
      throw new Error('Unexpected driver account query: ' + query);
    },
    release() {}
  });

  try {
    const user = await userModel.createDriverAccess('8', 'driver@example.com', 'bcrypt-hash');
    assert.deepEqual(user, {
      id: '52',
      email: 'driver@example.com',
      role: 'driver',
      active: true,
      chauffeur_id: '8'
    });
    const insert = queries.find(item => item.query.startsWith('INSERT INTO users'));
    assert.deepEqual(insert.values, ['driver@example.com', 'bcrypt-hash', '8']);
    assert.ok(queries.some(item => item.query === 'UPDATE chauffeurs SET email = $1 WHERE id = $2'));

    queries.length = 0;
    await userModel.disableDriverAccount('8');
    assert.deepEqual(sessionDeletionValues, ['52']);
    assert.ok(queries.findIndex(item => item.query.startsWith('DELETE FROM "app_sessions"')) <
      queries.findIndex(item => item.query === 'COMMIT'));

    queries.length = 0;
    const enabled = await userModel.enableDriverAccount('8');
    assert.equal(enabled.active, true);
    assert.ok(queries.some(item => item.query.includes('failed_login_attempts = 0')));
    assert.ok(queries.some(item => item.query.startsWith('DELETE FROM "app_sessions"')));
  } finally {
    pool.connect = originalConnect;
  }
});

test('admin access listing exposes only email and active status, never password hashes', async () => {
  const originalQuery = pool.query;
  let capturedSql;
  pool.query = async sql => {
    capturedSql = sql;
    return { rows: [{ chauffeur_id: '8', email: 'driver@example.com', active: true }] };
  };
  try {
    assert.deepEqual(await userModel.listDriverAccess(), [
      { chauffeur_id: '8', email: 'driver@example.com', active: true }
    ]);
    assert.match(capturedSql, /WHERE role = 'driver'/);
    assert.doesNotMatch(capturedSql, /password_hash/);
  } finally {
    pool.query = originalQuery;
  }
});

test('admin credential endpoints hash passwords and return them once with no-store headers', async () => {
  const originalHash = bcrypt.hash;
  const originalCreate = userModel.createDriverAccess;
  const originalReset = userModel.resetDriverPassword;
  const originalDisable = userModel.disableDriverAccount;
  const originalEnable = userModel.enableDriverAccount;
  let createArgs;
  let resetArgs;
  let disabledId;
  let enabledId;
  bcrypt.hash = async password => 'bcrypt-hash-for-' + password;
  userModel.createDriverAccess = async (...args) => {
    createArgs = args;
    return { email: args[1] };
  };
  userModel.resetDriverPassword = async (...args) => {
    resetArgs = args;
    return { email: 'driver@example.com' };
  };
  userModel.disableDriverAccount = async id => { disabledId = id; };
  userModel.enableDriverAccount = async id => {
    enabledId = id;
    return { email: 'driver@example.com', active: true };
  };

  function makeResponse() {
    return {
      statusCode: 200,
      headers: {},
      body: null,
      set(name, value) { this.headers[name] = value; return this; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      end() { this.ended = true; return this; }
    };
  }

  try {
    const createResponse = makeResponse();
    await adminDriverController.createAccess({
      params: { id: '8' },
      body: { email: 'driver@example.com', password: 'SableNuage274' }
    }, createResponse);
    assert.deepEqual(createArgs, ['8', 'driver@example.com', 'bcrypt-hash-for-SableNuage274']);
    assert.equal(createResponse.statusCode, 201);
    assert.deepEqual(createResponse.body, { email: 'driver@example.com', password: 'SableNuage274' });
    assert.equal(createResponse.headers['Cache-Control'], 'no-store');
    assert.equal(createResponse.headers.Pragma, 'no-cache');

    const resetResponse = makeResponse();
    await adminDriverController.resetPassword({
      params: { id: '8' },
      body: { password: 'TulipeSable389' }
    }, resetResponse);
    assert.deepEqual(resetArgs, ['8', 'bcrypt-hash-for-TulipeSable389']);
    assert.deepEqual(resetResponse.body, { email: 'driver@example.com', password: 'TulipeSable389' });
    assert.equal(resetResponse.headers['Cache-Control'], 'no-store');

    const disableResponse = makeResponse();
    await adminDriverController.disableAccess({ params: { id: '8' } }, disableResponse);
    assert.equal(disabledId, '8');
    assert.equal(disableResponse.statusCode, 204);
    assert.equal(disableResponse.ended, true);

    const enableResponse = makeResponse();
    await adminDriverController.enableAccess({ params: { id: '8' } }, enableResponse);
    assert.equal(enabledId, '8');
    assert.deepEqual(enableResponse.body, { email: 'driver@example.com', active: true });
  } finally {
    bcrypt.hash = originalHash;
    userModel.createDriverAccess = originalCreate;
    userModel.resetDriverPassword = originalReset;
    userModel.disableDriverAccount = originalDisable;
    userModel.enableDriverAccount = originalEnable;
  }
});

test('login uses role-specific rolling session lifetimes and replaces previous driver sessions', async () => {
  const originalAuthenticate = authModel.authenticate;
  const originalInvalidate = userModel.invalidateSessions;
  const events = [];
  const response = {
    body: null,
    json(body) { this.body = body; return this; },
    status() { return this; }
  };
  authModel.authenticate = async () => ({ id: '52', role: 'driver' });
  userModel.invalidateSessions = async userId => { events.push('invalidate:' + userId); };

  function requestSession() {
    return {
      cookie: { maxAge: 8 * 60 * 60 * 1000 },
      regenerate(callback) { events.push('regenerate'); callback(null); },
      save(callback) { events.push('save'); callback(null); }
    };
  }

  try {
    const driverRequest = { body: { email: 'driver@example.com', password: 'pass' }, session: requestSession() };
    await authController.login(driverRequest, response, error => { if (error) throw error; });
    assert.equal(driverRequest.session.cookie.maxAge, authController.DRIVER_SESSION_MAX_AGE);
    assert.ok(driverRequest.session.loginAt);
    assert.deepEqual(response.body, { authenticated: true, role: 'driver', userId: '52' });
    assert.deepEqual(events, ['invalidate:52', 'regenerate', 'save']);

    events.length = 0;
    authModel.authenticate = async () => ({ id: '1', role: 'admin' });
    const adminRequest = { body: { email: 'admin@example.com', password: 'pass' }, session: requestSession() };
    await authController.login(adminRequest, response, error => { if (error) throw error; });
    assert.equal(adminRequest.session.cookie.maxAge, authController.ADMIN_SESSION_MAX_AGE);
    assert.deepEqual(response.body, { authenticated: true, role: 'admin' });
    assert.deepEqual(events, ['regenerate', 'save']);

    const now = Date.now();
    assert.equal(sessionMaxAge({ role: 'driver', loginAt: now - 5 * 365 * 24 * 60 * 60 * 1000 }, now), DRIVER_SESSION_MAX_AGE);
    assert.equal(sessionMaxAge({ role: 'admin', loginAt: now - 7 * 60 * 60 * 1000 }, now), 60 * 60 * 1000);
    assert.equal(sessionMaxAge({ role: 'viewer', loginAt: now - 9 * 60 * 60 * 1000 }, now), 0);
    assert.equal(authController.ADMIN_SESSION_MAX_AGE, ADMIN_SESSION_MAX_AGE);
  } finally {
    authModel.authenticate = originalAuthenticate;
    userModel.invalidateSessions = originalInvalidate;
  }
});

test('driver session identity endpoint exposes only the authenticated driver ID', () => {
  const response = { body: null, json(body) { this.body = body; return this; } };
  authController.me({ session: { authenticated: true, role: 'driver', userId: '52' } }, response);
  assert.deepEqual(response.body, { authenticated: true, role: 'driver', userId: '52' });
  authController.me({ session: { authenticated: true, role: 'admin', userId: '1' } }, response);
  assert.deepEqual(response.body, { authenticated: true, role: 'admin' });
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
  const chauffeurValues = [];
  let releases = 0;
  pool.connect = async () => ({
    async query(query, values) {
      queries.push(query.trim());
      if (query === 'BEGIN' || query === 'COMMIT') return { rows: [] };
      if (query.startsWith('SELECT id, nom FROM chauffeurs') ||
          query.startsWith('SELECT id, matricule FROM vehicules') ||
          query.startsWith('SELECT id, vehicule_id, date_reparation')) return { rows: [] };
      if (query.startsWith('INSERT INTO chauffeurs')) {
        chauffeurValues.push(values);
        return { rows: [{ id: String(chauffeurValues.length), nom: values[0] }] };
      }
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
      d: [
        { id: '10', n: 'Conducteur avec email', p: '111', email: 'driver@example.com' },
        { id: '11', n: 'Ancien conducteur', p: '222' }
      ],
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
    assert.deepEqual(chauffeurValues, [
      ['Conducteur avec email', '111', 'driver@example.com'],
      ['Ancien conducteur', '222', null]
    ]);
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

test('backup import restores an admin-set vehicle fuel price by matricule', async () => {
  const originalConnect = pool.connect;
  const updates = [];
  pool.connect = async () => ({
    async query(query, values = []) {
      if (query === 'BEGIN' || query === 'COMMIT') return { rows: [] };
      if (query.startsWith('SELECT id, nom FROM chauffeurs')) return { rows: [] };
      if (query.startsWith('SELECT id, matricule FROM vehicules')) {
        return { rows: [{ id: '7', matricule: 'ABC-123' }] };
      }
      if (query.startsWith('SELECT id, vehicule_id, date_reparation')) return { rows: [] };
      if (query.startsWith('UPDATE vehicules SET prix_litre')) {
        updates.push(values);
        return { rows: [] };
      }
      throw new Error('Unexpected query in vehicle price backup test: ' + query);
    },
    release() {}
  });

  try {
    await importModel.importBackup({
      d: [],
      v: [{ id: 'old-id', m: 'ABC-123', pl: '2.500' }],
      r: [],
      f: []
    });
    assert.deepEqual(updates, [[2.5, '7']]);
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
  validateRow('vehicules', { prix_litre: 2.45 });
  validateRow('vehicules', { prix_litre: null });
  assert.throws(() => validateRow('vehicules', { type: 'Autobus' }), /Type de véhicule invalide/);
  assert.throws(() => validateRow('vehicules', { filiale: 'Unknown' }), /Filiale invalide/);
  assert.throws(() => validateRow('vehicules', { prix_litre: 0 }), /prix par litre/);
  assert.throws(() => validateRow('vehicules', { prix_litre: 1.2345 }), /3 décimales/);
  assert.throws(() => validateRow('vehicules', { assurance_fin: '2025-02-29' }), /YYYY-MM-DD/);
  assert.throws(() => validateRow('reparations', { date_reparation: '2025-05-01T12:00:00Z' }), /YYYY-MM-DD/);
  assert.throws(() => validateRow('chauffeurs', { email: 'not-an-email' }), /Adresse e-mail du chauffeur invalide/);
  assert.throws(() => validateRow('chauffeurs', { email: ' driver@example.com ' }), /Adresse e-mail du chauffeur invalide/);
  assert.doesNotThrow(() => validateRow('chauffeurs', { email: null }));
  assert.doesNotThrow(() => validateRow('chauffeurs', { email: 'driver@example.com' }));
  assert.ok(require('../models/data-model').getTableColumns('chauffeurs').includes('email'));
  assert.ok(require('../models/data-model').getTableColumns('vehicules').includes('prix_litre'));
});

test('driver fuel entries create a linked fuel event and transactional history with chained odometer', async () => {
  const originalConnect = pool.connect;
  const database = createDriverFuelDbMock({
    fuel: {
      id: '18',
      mois: '2026-12-01',
      litres: 10,
      montant: 20,
      index_debut: 11000,
      index_fin: 12000
    }
  });
  pool.connect = database.poolStub.connect;
  const submission = {
    vehiculeId: '7',
    userId: '9',
    email: 'conducteur@example.com',
    montant: '100.000',
    compteur: 13000,
    clientUuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    note: 'Ticket station'
  };

  try {
    const first = await driverFuelModel.create(submission);
    assert.equal(first.duplicate, false);
    assert.equal(first.entry.vehicule_id, '7');
    assert.equal(first.entry.user_id, '9');
    assert.equal(first.entry.litres, '50');
    assert.equal(first.entry.prix_litre, '2.000');
    assert.equal(database.state.entries.length, 1);
    assert.equal(database.state.fuel.length, 2);
    assert.equal(database.state.fuel[1].litres, 50);
    assert.equal(database.state.fuel[1].montant, 100);
    assert.equal(database.state.fuel[1].index_debut, 12000);
    assert.equal(database.state.fuel[1].index_fin, 13000);
    assert.equal(database.state.fuel[1].mois, '2026-12-17T10:00:00.000000Z');
    assert.deepEqual(database.state.history, [{
      action: 'Ajout',
      entite: 'Carburant',
      enregistrement_id: '1',
      libelle: 'ABC-123 · 2026-12',
      details: 'Montant : 100.000 DT · Compteur : 13000 · Conducteur : conducteur@example.com'
    }]);
    assert.ok(database.queries.some(query => query.sql.includes('FOR UPDATE')));

    const second = await driverFuelModel.create({
      ...submission,
      montant: 50,
      compteur: 14000,
      clientUuid: '8a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
    });
    assert.equal(second.duplicate, false);
    assert.equal(database.state.fuel.length, 3);
    assert.equal(database.state.fuel[2].index_debut, 13000);
    assert.equal(database.state.fuel[2].index_fin, 14000);
    assert.equal(database.state.fuel[2].litres, 25);
    assert.equal(database.state.fuel[2].montant, 50);
    assert.equal(database.state.fuel[2].mois, '2026-12-17T10:00:01.000000Z');

    const retry = await driverFuelModel.create(submission);
    assert.equal(retry.duplicate, true);
    assert.equal(retry.entry.id, first.entry.id);
    assert.equal(database.state.entries.length, 2);
    assert.equal(database.state.fuel.length, 3);
    assert.equal(database.state.history.length, 2);
    assert.equal(database.releases, 3);

    await assert.rejects(
      driverFuelModel.create({ ...submission, userId: '10' }),
      error => error.status === 409 && /déjà associé à une autre saisie/.test(error.message)
    );
    assert.equal(database.state.entries.length, 2);
    assert.equal(database.state.fuel.length, 3);
    assert.equal(database.releases, 4);
  } finally {
    pool.connect = originalConnect;
  }
});

test('driver fuel entry creates a monthly record from the preceding odometer when needed', async () => {
  const originalConnect = pool.connect;
  const database = createDriverFuelDbMock({
    fuel: {
      id: '18',
      mois: '2026-11-01',
      litres: 30,
      montant: 60,
      index_debut: 11000,
      index_fin: 12000
    }
  });
  pool.connect = database.poolStub.connect;

  try {
    const result = await driverFuelModel.create({
      vehiculeId: '7',
      userId: '9',
      email: 'conducteur@example.com',
      montant: 100,
      compteur: 13000,
      clientUuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
    });
    assert.equal(result.duplicate, false);
    assert.equal(database.state.fuel.length, 2);
    assert.deepEqual(database.state.fuel[1], {
      id: '1',
      vehicule_id: '7',
      mois: '2026-12-17T10:00:00.000000Z',
      litres: 50,
      montant: 100,
      index_debut: 12000,
      index_fin: 13000
    });
  } finally {
    pool.connect = originalConnect;
  }
});

test('driver fuel entry rejects invalid amount and odometer values', () => {
  const base = {
    vehiculeId: '7',
    userId: '9',
    email: 'conducteur@example.com',
    montant: 10,
    compteur: 100,
    clientUuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
  };

  assert.throws(() => driverFuelModel.validateSubmission({ ...base, montant: 0 }), /montant.*positif/i);
  assert.throws(() => driverFuelModel.validateSubmission({ ...base, montant: 1000000000 }), /montant.*positif/i);
  assert.throws(() => driverFuelModel.validateSubmission({ ...base, montant: 2000.001 }), /ne peut pas dépasser 2000 DT/);
  assert.throws(() => driverFuelModel.validateSubmission({ ...base, compteur: 0 }), /compteur.*entier/i);
  assert.throws(() => driverFuelModel.validateSubmission({ ...base, compteur: 1.5 }), /compteur.*entier/i);
  assert.throws(() => driverFuelModel.validateSubmission({ ...base, clientUuid: 'not-a-uuid' }), /Identifiant client invalide/);
});

test('driver fuel entry auto-adds montant and odometer to fiche vehicule even before admin sets fuel price', async () => {
  const originalConnect = pool.connect;
  const database = createDriverFuelDbMock({
    vehicle: { id: '7', matricule: 'ABC-123', statut: 'Actif', prix_litre: null }
  });
  pool.connect = database.poolStub.connect;

  try {
    const first = await driverFuelModel.create({
      vehiculeId: '7',
      userId: '9',
      email: 'conducteur@example.com',
      montant: 125,
      compteur: 600,
      clientUuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
    });
    assert.equal(first.duplicate, false);
    assert.equal(first.entry.prix_litre, null);
    assert.equal(first.entry.litres, null);
    assert.equal(first.entry.montant, '125');
    assert.equal(first.entry.compteur, 600);
    assert.equal(database.state.entries.length, 1);
    assert.equal(database.state.fuel.length, 1);
    assert.equal(database.state.fuel[0].montant, 125);
    assert.equal(database.state.fuel[0].litres, 0);
    assert.equal(database.state.fuel[0].index_debut, null);
    assert.equal(database.state.fuel[0].index_fin, 600);

    const second = await driverFuelModel.create({
      vehiculeId: '7',
      userId: '9',
      email: 'conducteur@example.com',
      montant: 80,
      compteur: 1100,
      clientUuid: '8a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
    });
    assert.equal(second.duplicate, false);
    assert.equal(database.state.fuel.length, 2);
    assert.equal(database.state.fuel[1].montant, 80);
    assert.equal(database.state.fuel[1].index_debut, 600);
    assert.equal(database.state.fuel[1].index_fin, 1100);
    assert.ok(database.queries.some(query => query.sql === 'COMMIT'));
  } finally {
    pool.connect = originalConnect;
  }
});

test('driver fuel entry rejects inactive vehicles and lower odometer readings', async () => {
  const originalConnect = pool.connect;
  const inactiveDb = createDriverFuelDbMock({
    vehicle: { id: '7', matricule: 'ABC-123', statut: 'En panne' }
  });
  pool.connect = inactiveDb.poolStub.connect;
  const base = {
    vehiculeId: '7',
    userId: '9',
    email: 'conducteur@example.com',
    montant: 20,
    compteur: 100,
    clientUuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
  };

  try {
    await assert.rejects(driverFuelModel.create(base), error => error.status === 409 && /n’est pas actif/.test(error.message));
    assert.equal(inactiveDb.state.entries.length, 0);
    assert.ok(inactiveDb.queries.some(query => query.sql === 'ROLLBACK'));

    const lowerDb = createDriverFuelDbMock({
      fuel: { id: '18', mois: '2026-12-01', index_fin: 101 }
    });
    pool.connect = lowerDb.poolStub.connect;
    await assert.rejects(
      driverFuelModel.create(base),
      error => error.status === 409 && /inférieur au dernier relevé \(101\)/.test(error.message)
    );
    assert.equal(lowerDb.state.entries.length, 0);
    assert.equal(lowerDb.state.fuel.length, 1);
    assert.equal(lowerDb.state.history.length, 0);
    assert.ok(lowerDb.queries.some(query => query.sql === 'ROLLBACK'));
  } finally {
    pool.connect = originalConnect;
  }
});

test('driver fuel transaction rolls back ledger and fuel rows when history insertion fails', async () => {
  const originalConnect = pool.connect;
  const database = createDriverFuelDbMock({ failOn: 'INSERT INTO historique' });
  pool.connect = database.poolStub.connect;

  try {
    await assert.rejects(
      driverFuelModel.create({
        vehiculeId: '7',
        userId: '9',
        email: 'conducteur@example.com',
        montant: 20,
        prixLitre: 2,
        compteur: 100,
        clientUuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
      }),
      /simulated driver fuel failure/
    );
    assert.ok(database.queries.some(query => query.sql === 'BEGIN'));
    assert.ok(database.queries.some(query => query.sql === 'ROLLBACK'));
    assert.ok(!database.queries.some(query => query.sql === 'COMMIT'));
    assert.equal(database.state.entries.length, 0);
    assert.equal(database.state.fuel.length, 0);
    assert.equal(database.state.history.length, 0);
    assert.equal(database.releases, 1);
  } finally {
    pool.connect = originalConnect;
  }
});

test('driver role middleware blocks administrative routes and restricts driver routes', () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  let nextCalled = false;

  requireDriver({ session: { role: 'viewer' } }, response, () => { nextCalled = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(nextCalled, false);

  response.statusCode = 200;
  response.body = null;
  rejectDriver({ session: { role: 'driver' } }, response, () => { nextCalled = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(nextCalled, false);

  response.statusCode = 200;
  response.body = null;
  rejectDriver({ session: { role: 'admin' } }, response, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('driver API endpoints search active vehicles, expose odometer, and scope entries to the session user', async () => {
  const originalSearch = driverModel.searchActiveVehicles;
  const originalOdometer = driverModel.getActiveVehicleOdometer;
  const originalList = driverModel.listOwnFuelEntries;
  const originalCreate = driverFuelModel.create;
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  const authenticatedUser = { id: '42', email: 'driver@example.com', role: 'driver' };

  try {
    let searchArgs;
    driverModel.searchActiveVehicles = async (...args) => {
      searchArgs = args;
      return [{ id: '7', matricule: 'ABC-123' }];
    };
    await driverController.searchVehicles({
      query: { q: 'ABC' },
      authenticatedUser
    }, response);
    assert.deepEqual(searchArgs, ['ABC', '42']);
    assert.deepEqual(response.body, [{ id: '7', matricule: 'ABC-123' }]);

    response.statusCode = 200;
    response.body = null;
    await driverController.searchVehicles({
      query: { q: ['ABC', 'DEF'] },
      authenticatedUser
    }, response);
    assert.equal(response.statusCode, 400);

    driverModel.getActiveVehicleOdometer = async id => ({
      id, matricule: 'ABC-123', dernier_compteur: '12345.000'
    });
    response.statusCode = 200;
    response.body = null;
    await driverController.lastOdometer({ params: { id: '7' } }, response);
    assert.deepEqual(response.body, { id: '7', matricule: 'ABC-123', dernierCompteur: 12345 });

    let created;
    driverFuelModel.create = async submission => {
      created = submission;
      return { entry: { id: '81' }, duplicate: false };
    };
    response.statusCode = 200;
    response.body = null;
    await driverController.createFuelEntry({
      authenticatedUser,
      body: {
        vehiculeId: '7',
        montant: 50,
        compteur: 12346,
        clientUuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        userId: '1',
        email: 'attacker@example.com'
      }
    }, response);
    assert.equal(response.statusCode, 201);
    assert.equal(created.userId, '42');
    assert.equal(created.email, 'driver@example.com');
    assert.equal(Object.prototype.hasOwnProperty.call(created, 'prixLitre'), false);

    driverModel.listOwnFuelEntries = async userId => [{ user_id: userId }];
    response.statusCode = 200;
    response.body = null;
    await driverController.ownFuelEntries({ authenticatedUser }, response);
    assert.deepEqual(response.body, [{ user_id: '42' }]);
  } finally {
    driverModel.searchActiveVehicles = originalSearch;
    driverModel.getActiveVehicleOdometer = originalOdometer;
    driverModel.listOwnFuelEntries = originalList;
    driverFuelModel.create = originalCreate;
  }
});

test('driver read queries are parameterized and latest-entry results are capped at ten', async () => {
  const originalQuery = pool.query;
  const queries = [];
  try {
    pool.query = async (sql, values) => {
      queries.push({ sql, values });
      if (sql.includes('FROM vehicules') && sql.includes('POSITION')) {
        return { rows: [{ id: '7', matricule: 'ABC-123' }] };
      }
      if (sql.includes('LEFT JOIN LATERAL')) {
        return { rows: [{ id: '7', matricule: 'ABC-123', dernier_compteur: '12345' }] };
      }
      return { rows: [{ id: '81', user_id: '42' }] };
    };

    assert.deepEqual(await driverModel.searchActiveVehicles('ABC', '42'), [{ id: '7', matricule: 'ABC-123' }]);
    assert.deepEqual(await driverModel.getActiveVehicleOdometer('7'), {
      id: '7', matricule: 'ABC-123', dernier_compteur: '12345'
    });
    assert.deepEqual(await driverModel.listOwnFuelEntries('42'), [{ id: '81', user_id: '42' }]);
    assert.equal(queries[0].values[0], 'ABC');
    assert.match(queries[0].sql, /statut = 'Actif'/);
    assert.equal(queries[1].values[0], '7');
    assert.equal(queries[2].values[0], '42');
    assert.match(queries[2].sql, /WHERE saisies\.user_id = \$1/);
    assert.match(queries[2].sql, /LIMIT 10/);
  } finally {
    pool.query = originalQuery;
  }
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

test('Express app builds and serves the driver pages with strict path-scoped CSP', async () => {
  const { app } = require('../server');
  assert.equal(typeof app, 'function');
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const origin = 'http://127.0.0.1:' + address.port;
  try {
    const page = await fetch(origin + '/saisie/');
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /Gestion de flotte/);
    assert.match(html, /id="themeSelect"/);
    assert.match(html, /<h2 id="loginTitle">Connexion<\/h2>/);
    assert.doesNotMatch(html, /Connexion chauffeur/);
    assert.match(html, /Saisie carburant/);
    assert.match(html, /\/saisie\/app\.js/);
    assert.match(html, /inputmode="decimal"/);
    assert.match(html, /inputmode="numeric"/);
    assert.doesNotMatch(html, /priceInput|Prix par litre/);
    assert.match(html, /Mes 10 dernières saisies/);
    assert.match(html, /rel="manifest" href="\/saisie\/manifest\.webmanifest"/);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
    assert.doesNotMatch(html, /\sstyle\s*=/i);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /style-src 'self'/);
    assert.match(csp, /script-src-attr 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline/);

    const script = await fetch(origin + '/saisie/app.js');
    const scriptText = await script.text();
    assert.equal(script.status, 200);
    assert.match(scriptText, /\/api\/driver\/fuel/);
    assert.match(scriptText, /isAdminPanelRole/);
    assert.match(scriptText, /window\.location\.assign\('\/'\)/);
    assert.doesNotMatch(scriptText, /on(click|submit|input)\s*=/i);

    const style = await fetch(origin + '/saisie/app.css');
    assert.equal(style.status, 200);
    assert.match(style.headers.get('content-security-policy'), /style-src 'self'/);
    const styleText = await style.text();
    assert.match(styleText, /prefers-color-scheme:\s*dark/);
    assert.match(styleText, /--ac:\s*#124d82/);

    const manifestResponse = await fetch(origin + '/saisie/manifest.webmanifest');
    const manifest = await manifestResponse.json();
    assert.equal(manifestResponse.status, 200);
    assert.equal(manifest.start_url, '/saisie/');
    assert.equal(manifest.scope, '/saisie/');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some(icon => icon.sizes === '192x192'));
    assert.ok(manifest.icons.some(icon => icon.sizes === '512x512'));
    assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
    for (const [filename, expectedSize] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-maskable-512.png', 512]]) {
      const iconResponse = await fetch(origin + '/saisie/icons/' + filename);
      const icon = Buffer.from(await iconResponse.arrayBuffer());
      assert.equal(iconResponse.status, 200);
      assert.equal(icon.readUInt32BE(16), expectedSize);
      assert.equal(icon.readUInt32BE(20), expectedSize);
      assert.deepEqual(icon.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    }

    const serviceWorker = await fetch(origin + '/saisie/service-worker.js');
    const workerText = await serviceWorker.text();
    assert.equal(serviceWorker.status, 200);
    assert.match(workerText, /SHELL_PATHS/);
    assert.doesNotMatch(workerText, /\/api\//);

    const adminPage = await fetch(origin + '/');
    assert.equal(adminPage.status, 200);
    assert.match(adminPage.headers.get('content-security-policy'), /unsafe-inline/);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('driver HTTP session reaches auth and driver endpoints, redirects root, and stays 403 on admin assets and data routes', async () => {
  const { app } = require('../server');
  const originalAuthenticate = authModel.authenticate;
  const originalInvalidate = userModel.invalidateSessions;
  const originalFindActiveById = userModel.findActiveById;
  const originalQuery = pool.query;
  const sessions = new Map();
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;

  pool.query = async (sql, values = []) => {
    if (sql.includes('SELECT sess FROM "app_sessions"')) {
      const sess = sessions.get(values[0]);
      return { rows: sess ? [{ sess: JSON.parse(JSON.stringify(sess)) }] : [] };
    }
    if (sql.includes('INSERT INTO "app_sessions"')) {
      const sid = values[2];
      const sess = typeof values[0] === 'string' ? JSON.parse(values[0]) : JSON.parse(JSON.stringify(values[0]));
      sessions.set(sid, sess);
      return { rows: [{ sid }] };
    }
    if (sql.includes('UPDATE "app_sessions"')) {
      const sid = values[1];
      return { rows: sessions.has(sid) ? [{ sid }] : [] };
    }
    if (sql.includes('DELETE FROM "app_sessions"')) {
      sessions.delete(values[0]);
      return { rows: [] };
    }
    throw new Error('Unexpected pool.query in HTTP session test: ' + sql);
  };
  userModel.invalidateSessions = async () => {};
  userModel.findActiveById = async id => ({ id: String(id), role: 'driver', email: 'driver@example.com' });
  authModel.authenticate = async email => {
    if (email === 'driver@example.com') return { id: '42', role: 'driver', email };
    if (email === 'admin@example.com') return { id: '1', role: 'admin', email };
    return null;
  };

  try {
    const loginRes = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'driver@example.com', password: 'secret' })
    });
    assert.equal(loginRes.status, 200);
    assert.deepEqual(await loginRes.json(), { authenticated: true, role: 'driver', userId: '42' });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const rootRes = await fetch(origin + '/', { headers: { Cookie: cookie }, redirect: 'manual' });
    assert.equal(rootRes.status, 302);
    assert.equal(rootRes.headers.get('location'), '/saisie/');

    const meRes = await fetch(origin + '/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal(meRes.status, 200);
    assert.deepEqual(await meRes.json(), { authenticated: true, role: 'driver', userId: '42' });

    for (const blockedPath of ['/script.js', '/style.css', '/api/data/vehicules']) {
      const blockedRes = await fetch(origin + blockedPath, { headers: { Cookie: cookie } });
      assert.equal(blockedRes.status, 403);
      assert.deepEqual(await blockedRes.json(), { error: 'Accès interdit aux conducteurs.' });
    }

    const adminSwitchRes = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ email: 'admin@example.com', password: 'secret' })
    });
    assert.equal(adminSwitchRes.status, 200);
    assert.deepEqual(await adminSwitchRes.json(), { authenticated: true, role: 'admin' });
    const adminCookie = adminSwitchRes.headers.get('set-cookie').split(';')[0];

    const logoutRes = await fetch(origin + '/api/auth/logout', {
      method: 'POST',
      headers: { Cookie: adminCookie }
    });
    assert.equal(logoutRes.status, 204);
  } finally {
    authModel.authenticate = originalAuthenticate;
    userModel.invalidateSessions = originalInvalidate;
    userModel.findActiveById = originalFindActiveById;
    pool.query = originalQuery;
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
