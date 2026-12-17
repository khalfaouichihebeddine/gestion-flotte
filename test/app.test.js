const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptSource = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');
const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const schemaSource = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');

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

test('schema.sql and server.js include indexes, DATE parser, row validation, and historique logging', () => {
  assert.match(schemaSource, /vehicules_chauffeur_id_idx/);
  assert.match(schemaSource, /reparations_vehicule_id_idx/);
  assert.match(schemaSource, /carburant_vehicule_id_idx/);
  assert.match(schemaSource, /CREATE TABLE IF NOT EXISTS historique/);
  assert.match(serverSource, /types\.setTypeParser\(1082/);
  assert.match(serverSource, /function validateRow/);
  assert.match(serverSource, /\/api\/data\/historique/);
  assert.match(serverSource, /async function logHistory/);
});
