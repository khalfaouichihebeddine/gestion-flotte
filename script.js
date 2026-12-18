
const B = ['CBK', 'CBK Distribution', 'SBE', 'SBPI', 'Avibus'], T = ['Camion', 'Voiture', 'Chariot élévateur'];
const emptyState = () => ({ v: [], r: [], f: [], d: [] });
let savedView = {}; try { savedView = JSON.parse(localStorage.getItem('flotte_view') || '{}') || {} } catch (e) { }
const validTabs = ['dash', 'fiche', 'drv', 'hist', 'bk'];
let S = emptyState(), H = [], tab = validTabs.includes(savedView.tab) ? savedView.tab : 'dash', fb = '', ed = null, edd = null, edr = null, op = null, cur = savedView.cur || null, kp = null, rn = null, q = '', rf = '', ff = '', fMonth = '', dl = null, sortBy = 'urg', histFilter = '', histSearch = '';
let authenticated = false, loading = true, dataReady = false, saving = false, vehicleFormOpen = false, driverFormOpen = false, repairFormOpen = false, fuelFormOpen = false, editFuelPriceId = null, ficheSection = null, rowMenu = null, statusFilter = '', statusFilterOpen = null, statusMenu = null;
let currentRole = null, driverAccess = [], accessFormAction = null, accessChauffeurId = null, credentialCard = null, accessError = '', credentialMessage = '';
let themePreference = 'auto';
try { const savedTheme = localStorage.getItem('flotte_theme'); if (['auto', 'light', 'dark'].includes(savedTheme)) themePreference = savedTheme } catch (e) { }
function setTheme(theme) {
  themePreference = ['auto', 'light', 'dark'].includes(theme) ? theme : 'auto';
  if (themePreference === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', themePreference);
  try { localStorage.setItem('flotte_theme', themePreference) } catch (e) { }
  const select = $('#themeSelect'); if (select) select.value = themePreference
}
const $ = s => document.querySelector(s);
const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const blank = v => v == null || String(v).trim() === '' ? '' : String(v);
const nullIfBlank = v => blank(v) === '' ? null : String(v).trim();
const nullNumber = v => { if (blank(v) === '') return null; const n = Number(v); if (!Number.isFinite(n)) throw new Error('Une valeur numérique est invalide.'); return n };
const driverIdFor = name => { const d = S.d.find(x => x.n.trim().toLowerCase() === String(name || '').trim().toLowerCase()); return d ? d.id : null };
const STATUTS = ['Actif', 'Non actif', 'En panne'];
const normalizeStatut = s => s === 'Panne' ? 'En panne' : STATUTS.includes(s) ? s : 'Actif';
const statutBadgeClass = s => ({ Actif: 'ok', 'Non actif': 'mu', 'En panne': 'er' }[normalizeStatut(s)] || 'ok');
const statutBadge = s => '<span class="b ' + statutBadgeClass(s) + '">' + E(normalizeStatut(s)) + '</span>';
const statusButtons = v => '<div class="status-btn-group" role="group" aria-label="Changer le statut">' + STATUTS.map(st => '<button type="button" class="s status-btn' + (v.st === st ? ' is-current is-' + statutBadgeClass(st) : '') + '" onclick="setVehicleStatus(\'' + v.id + '\',\'' + st + '\')"' + (v.st === st ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' + E(st) + '</button>').join('') + '</div>';
const vehicleRow = (v, chauffeur_id) => ({ matricule: v.m, type: nullIfBlank(v.t), filiale: nullIfBlank(v.b), chauffeur_id, statut: normalizeStatut(v.st), visite_fin: nullIfBlank(v.vt), visite_debut: nullIfBlank(v.vt0), assurance_fin: nullIfBlank(v.as), assurance_debut: nullIfBlank(v.as0), taxe_fin: nullIfBlank(v.tx), taxe_debut: nullIfBlank(v.tx0), carte_fin: nullIfBlank(v.ci), carte_debut: nullIfBlank(v.ci0), ...(v.pl !== undefined ? { prix_litre: v.pl === '' || v.pl == null ? null : Number(v.pl) } : {}) });
const isoDate = d => {
  const s = blank(d).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }
  return s.slice(0, 10);
};
const appVehicle = (v, drivers = S.d) => ({ id: String(v.id), m: blank(v.matricule), t: blank(v.type), b: blank(v.filiale), c: blank(drivers.find(d => String(d.id) === String(v.chauffeur_id))?.n), st: normalizeStatut(v.statut), vt: isoDate(v.visite_fin), vt0: isoDate(v.visite_debut), as: isoDate(v.assurance_fin), as0: isoDate(v.assurance_debut), tx: isoDate(v.taxe_fin), tx0: isoDate(v.taxe_debut), ci: isoDate(v.carte_fin), ci0: isoDate(v.carte_debut), pl: blank(v.prix_litre) });
async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') {
      authenticated = false; currentRole = null; driverAccess = []; credentialCard = null; accessFormAction = null; loading = false; dataReady = false; S = emptyState(); R()
    }
    if (response.status === 403 && result && result.error === 'Accès interdit aux conducteurs.') {
      window.location.assign('/saisie/');
      return null;
    }
    throw new Error(result && result.error ? result.error : 'Erreur réseau.');
  }
  return result;
}
async function selectAll(table) { return request('/api/data/' + table) }
const mapHistory = rows => (rows || []).map(x => ({
  id: String(x.id),
  at: blank(x.created_at),
  ac: blank(x.action),
  en: blank(x.entite),
  rid: x.enregistrement_id != null ? String(x.enregistrement_id) : '',
  lb: blank(x.libelle),
  dt: blank(x.details)
}));
async function loadData() {
  const accessRequest = currentRole === 'admin' ? request('/api/admin/chauffeurs/access') : Promise.resolve([]);
  const [drivers, vehicles, repairs, fuel, history, access] = await Promise.all([
    ...['chauffeurs', 'vehicules', 'reparations', 'carburant', 'historique'].map(selectAll),
    accessRequest
  ]);
  driverAccess = access;
  S = {
    d: drivers.map(x => ({ id: String(x.id), n: blank(x.nom), p: blank(x.telephone), email: blank(x.email) })),
    v: vehicles.map(x => appVehicle(x, drivers.map(d => ({ id: d.id, n: d.nom })))),
    r: repairs.map(x => ({ id: String(x.id), v: String(x.vehicule_id), d: isoDate(x.date_reparation), p: blank(x.pieces), n: blank(x.num_piece), m: blank(x.montant), o: blank(x.observation) })),
    f: fuel.map(x => ({ id: String(x.id), v: String(x.vehicule_id), mo: blank(x.mois), l: blank(x.litres), a: blank(x.montant), i0: blank(x.index_debut), i1: blank(x.index_fin) }))
  };
  H = mapHistory(history);
}
async function refreshHistory() {
  try { H = mapHistory(await selectAll('historique')); if (tab === 'hist') R() }
  catch (error) { setStatus('Chargement de l’historique impossible : ' + (error.message || 'erreur inconnue')) }
}
async function refreshFuel() {
  try {
    const fuel = await selectAll('carburant');
    S.f = fuel.map(x => ({ id: String(x.id), v: String(x.vehicule_id), mo: blank(x.mois), l: blank(x.litres), a: blank(x.montant), i0: blank(x.index_debut), i1: blank(x.index_fin) }));
    if (tab === 'fiche') R();
  } catch (error) {
    setStatus('Chargement du carburant impossible : ' + (error.message || 'erreur inconnue'));
  }
}
async function insertOne(table, row, upsert = false) { return request('/api/data/' + table + (upsert ? '?upsert=1' : ''), { method: 'POST', body: row }) }
async function updateOne(table, id, row) { return request('/api/data/' + table + '/' + encodeURIComponent(id), { method: 'PUT', body: row }) }
async function deleteOne(table, id) { return request('/api/data/' + table + '/' + encodeURIComponent(id), { method: 'DELETE' }) }
async function save(write, action = 'Enregistrement', errorSel = null) {
  if (saving) return { ok: false, busy: true };
  saving = true;
  try {
    const data = await write();
    setStatus('');
    return { ok: true, data };
  } catch (error) {
    const message = error && error.message ? error.message : 'Erreur inconnue';
    const errEl = errorSel ? $(errorSel) : null;
    if (errEl) { errEl.textContent = action + ' impossible : ' + message; return { ok: false } }
    let recovery = ''; try { await loadData(); dataReady = true; recovery = 'Les données ont été rechargées depuis PostgreSQL.' } catch (reloadError) { recovery = 'Rechargement impossible : ' + (reloadError.message || 'erreur inconnue') + '.' }
    setStatus(action + ' impossible : ' + message + '. ' + recovery); R(); return { ok: false }
  } finally {
    saving = false;
  }
}
function setStatus(message) { const status = $('#status'); if (status) status.textContent = message || '' }
const vs = () => S.v.filter(v => !fb || v.b === fb);
const vf = id => S.v.find(x => x.id === id);
const vn = id => { const v = vf(id); return v ? v.m : '(supprimé)' };
const inB = id => { const v = vf(id); return !fb || (v && v.b === fb) };
const days = d => { const s = isoDate(d); return s ? Math.round((new Date(s + 'T00:00:00') - new Date(new Date().toDateString())) / 864e5) : null };
const fmt = d => { const s = isoDate(d); return s ? s.split('-').reverse().join('/') : '' };
const money = n => (Number(n) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DOCS = [['vt', 'Visite technique'], ['as', 'Assurance'], ['tx', 'Taxe / vignette'], ['ci', 'Carte d’exploitation']];
const docsOf = v => DOCS.filter(d => d[0] !== 'ci' || v.t === 'Camion').map(d => [d[1], v[d[0]], v[d[0] + '0']]);
function badge(d, s) {
  const n = days(d); if (n === null) return '<span class="no">—</span>';
  const c = n < 0 ? 'er' : n <= 20 ? 'wa' : 'ok'; const t = n < 0 ? 'Expiré · ' + (-n) + ' j' : n === 0 ? 'Aujourd’hui' : n + ' j';
  return '<div class="badge-stack"><span class="b ' + c + '">' + t + '</span><span class="m badge-date">' + (s ? fmt(s) + ' → ' : '') + fmt(d) + '</span></div>'
}
const opt = (a, s) => a.map(x => '<option' + (x === s ? ' selected' : '') + '>' + E(x) + '</option>').join('');
const vopt = (s, all) => (all ? '<option value="">Tous les véhicules</option>' : '') + vs().map(v => '<option value="' + v.id + '"' + (v.id === s ? ' selected' : '') + '>' + E(v.m) + ' — ' + E(v.b) + '</option>').join('');
function openTab(nextTab) {
  tab = nextTab; ficheSection = null; editFuelPriceId = null; dl = null; closeDashMenus(); R();
  if (nextTab === 'hist') refreshHistory();
  if (nextTab === 'fiche') refreshFuel();
}
function openVehicleFiche(id) {
  cur = id; ficheSection = null; editFuelPriceId = null; closeDashMenus(); tab = 'fiche'; R(); scrollTo(0, 0);
  refreshFuel();
}
function R() {
  if (!validTabs.includes(tab)) tab = 'dash';
  try { localStorage.setItem('flotte_view', JSON.stringify({ tab, cur })) } catch (e) { }
  const nav = document.querySelector('.bar');
  if (loading) { nav.hidden = true; $('#main').innerHTML = '<div class="c loading-box"><span class="spinner" aria-hidden="true"></span><span>Chargement des données…</span></div>'; return }
  if (!authenticated) { nav.hidden = true; $('#main').innerHTML = loginForm(); return }
  nav.hidden = false; $('#sessionActions').innerHTML = '<button type="button" class="btn-logout" onclick="logout()" title="Se déconnecter"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg><span>Déconnexion</span></button>';
  if (!dataReady) { $('#main').innerHTML = '<div class="c"><p>Impossible de charger les données.</p><button class="p" onclick="retryLoad()">Réessayer</button></div>'; return }
  $('#fb').innerHTML = '<option value="">Toutes les filiales</option>' + opt(B, fb); $('#fb').value = fb;
  const N = [['dash', 'Tableau de bord'], ['fiche', 'Fiche véhicule'], ['drv', 'Chauffeurs'], ['hist', 'Historique'], ['bk', 'Sauvegarde']];
  $('#tabs').innerHTML = N.map(n => '<button class="t' + (tab === n[0] ? ' on' : '') + '" onclick="openTab(\'' + n[0] + '\')">' + n[1] + '</button>').join('');
  const view = ({ dash: Dash, fiche: Fiche, drv: Drv, hist: Hist, bk: Bk })[tab]();
  $('#main').innerHTML = view + (vehicleFormOpen ? Veh() : '');
  const actionIcons = {
    Modifier: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    Supprimer: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    'Suppr.': '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>'
  };
  $('#main').querySelectorAll('button').forEach(button => {
    if (button.classList.contains('row-menu-item')) return;
    const label = button.textContent.trim();
    if (label === 'Confirmer ?') { button.classList.add('icon-action', 'is-confirm'); button.title = 'Confirmer la suppression'; button.setAttribute('aria-label', button.title); return }
    if (!actionIcons[label]) return;
    button.classList.add('icon-action', label === 'Modifier' ? 'is-edit' : 'is-delete'); button.title = label === 'Modifier' ? 'Modifier' : 'Supprimer'; button.setAttribute('aria-label', button.title);
    button.innerHTML = actionIcons[label]
  });
  if (vehicleFormOpen) { tg(); const dialog = $('#vehicleDialog'); if (dialog && !dialog.open) dialog.showModal() }
  if (tab === 'drv' && driverFormOpen) { const dialog = $('#driverDialog'); if (dialog && !dialog.open) dialog.showModal() }
  if (tab === 'drv' && accessFormAction) { const dialog = $('#accessDialog'); if (dialog && !dialog.open) dialog.showModal() }
  if (tab === 'drv' && credentialCard) { const dialog = $('#credentialDialog'); if (dialog && !dialog.open) dialog.showModal() }
  if (tab === 'fiche' && repairFormOpen) { const dialog = $('#repairDialog'); if (dialog && !dialog.open) dialog.showModal() }
  if (tab === 'fiche' && fuelFormOpen) { const dialog = $('#fuelDialog'); if (dialog && !dialog.open) dialog.showModal() }
}
function loginForm() { return '<div class="c auth"><div class="auth-head"><h2>Connexion</h2><p class="m">Connectez-vous pour accéder au suivi de la flotte.</p></div><form class="auth-form" onsubmit="login(event)"><label>Email<input id="loginEmail" type="email" autocomplete="username" placeholder="nom@entreprise.com" required></label><label>Mot de passe<input id="loginPassword" type="password" autocomplete="current-password" placeholder="••••••••" required></label><button class="p" type="submit">Se connecter</button><div class="err" id="loginError"></div></form></div>' }
async function login(event) {
  event.preventDefault(); setStatus(''); const email = $('#loginEmail').value.trim(), password = $('#loginPassword').value;
  try {
    const session = await request('/api/auth/login', { method: 'POST', body: { email, password } });
    if (session.role === 'driver') { window.location.assign('/saisie/'); return }
    currentRole = session.role;
    await acceptSession();
  } catch (error) { $('#loginError').textContent = 'Connexion impossible : ' + (error.message || 'erreur réseau') }
}
async function acceptSession() {
  authenticated = true; loading = true; dataReady = false; R();
  try { await loadData(); dataReady = true; setStatus('') } catch (error) { setStatus('Chargement PostgreSQL impossible : ' + (error.message || 'erreur inconnue')); dataReady = false }
  finally { loading = false; R() }
}
async function retryLoad() {
  if (!authenticated) return; loading = true; dataReady = false; R();
  try { await loadData(); dataReady = true; setStatus('') } catch (error) { setStatus('Chargement PostgreSQL impossible : ' + (error.message || 'erreur inconnue')) }
  finally { loading = false; R() }
}
async function logout() {
  try {
    await request('/api/auth/logout', { method: 'POST' });
    authenticated = false; currentRole = null; driverAccess = []; credentialCard = null; accessFormAction = null; dataReady = false; S = emptyState(); setStatus(''); R()
  } catch (error) { setStatus('Déconnexion impossible : ' + (error.message || 'erreur réseau')) }
}
async function start() {
  R();
  try {
    const session = await request('/api/auth/me');
    if (session.authenticated) {
      if (session.role === 'driver') { window.location.assign('/saisie/'); return }
      currentRole = session.role;
      await acceptSession();
    } else { loading = false; R() }
  }
  catch (error) { loading = false; setStatus('Initialisation impossible : ' + (error.message || 'erreur inconnue')); R() }
}
const exportBtn = (fn, disabled, title) => '<button type="button" class="btn-export" onclick="' + fn + '"' + (disabled ? ' disabled' : '') + ' title="' + E(title) + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Exporter Excel</span></button>';
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadXlsx(filename, sheetName, rows) {
  downloadBlob(filename, buildXlsx(sheetName, rows));
}
const SORT_OPTS = [['urg', 'Tri : Urgence'], ['m', 'Tri : Matricule'], ['t', 'Tri : Type'], ['b', 'Tri : Filiale'], ['c', 'Tri : Chauffeur'], ['st', 'Tri : Statut'], ['vt', 'Tri : Visite technique'], ['as', 'Tri : Assurance'], ['tx', 'Tri : Taxe / vignette'], ['ci', 'Tri : Carte d’exploitation']];
function sortVehicles(list) {
  const dateKey = (v, k) => (k === 'ci' && v.t !== 'Camion') || !v[k] ? '9999-99-99' : v[k];
  return list.slice().sort((a, b) => {
    if (sortBy === 'urg') return urg(a) - urg(b);
    if (['vt', 'as', 'tx', 'ci'].includes(sortBy)) return dateKey(a, sortBy).localeCompare(dateKey(b, sortBy)) || urg(a) - urg(b);
    const av = String(a[sortBy] || '').trim(), bv = String(b[sortBy] || '').trim();
    if (!av && bv) return 1; if (av && !bv) return -1;
    return av.localeCompare(bv, 'fr', { numeric: true, sensitivity: 'base' }) || urg(a) - urg(b);
  });
}
function menuCoords(event, height = 96) {
  const rect = event && event.currentTarget && event.currentTarget.getBoundingClientRect ? event.currentTarget.getBoundingClientRect() : { right: 32, bottom: 120, top: 88 };
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const right = Math.max(8, vw - rect.right);
  const top = rect.bottom + height > vh ? Math.max(8, rect.top - height + 10) : rect.bottom + 4;
  return { top, right };
}
function closeDashMenus() { rowMenu = null; dl = null; statusFilterOpen = null; statusMenu = null }
function toggleRowMenu(event, id) {
  if (event && event.stopPropagation) event.stopPropagation();
  const same = rowMenu && rowMenu.id === id;
  closeDashMenus();
  if (same) { R(); return }
  rowMenu = { id, ...menuCoords(event, 96) }; R();
}
function toggleStatusFilterMenu(event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const open = Boolean(statusFilterOpen);
  closeDashMenus();
  if (open) { R(); return }
  statusFilterOpen = menuCoords(event, 168); R();
}
function toggleRowStatusMenu(event, id) {
  if (event && event.stopPropagation) event.stopPropagation();
  const same = statusMenu && statusMenu.id === id;
  closeDashMenus();
  if (same) { R(); return }
  statusMenu = { id, ...menuCoords(event, 132) }; R();
}
function setStatusFilter(st) {
  statusFilter = st ? normalizeStatut(st) : '';
  statusFilterOpen = null; R();
}
function Dash() {
  const vehicles = vs();
  const al = []; vehicles.filter(v => normalizeStatut(v.st) === 'Actif').forEach(v => docsOf(v).forEach(d => { const n = days(d[1]); if (n !== null && n <= 20) al.push({ v, d: d[0], date: d[1], s: d[2], n }) }));
  al.sort((a, b) => a.n - b.n); const ex = al.filter(a => a.n < 0).length;
  const counts = { Actif: 0, 'Non actif': 0, 'En panne': 0 };
  vehicles.forEach(v => { counts[normalizeStatut(v.st)] += 1 });
  const list = sortVehicles(vehicles.filter(vm));
  const sortSel = '<select id="sortSelect" class="sort-select" aria-label="Trier les véhicules" onchange="sortBy=this.value;R()">' + SORT_OPTS.map(o => '<option value="' + o[0] + '"' + (sortBy === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
  const sortLabel = (SORT_OPTS.find(o => o[0] === sortBy) || SORT_OPTS[0])[1].replace(/^Tri\s*:\s*/, '');
  const statusKpi = (st, cls) => '<div class="kpi-card ' + cls + (kp === 'st:' + st ? ' is-active' : '') + '" onclick="closeDashMenus();kp=kp===\'st:' + st + '\'?null:\'st:' + st + '\';R()"><span class="kpi-label">' + E(st) + '</span><b>' + counts[st] + '</b></div>';
  const listIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
  const statusFilterBtn = '<button type="button" class="s status-filter-btn' + (statusFilter ? ' is-filtered' : '') + (statusFilterOpen ? ' is-open' : '') + '" onclick="toggleStatusFilterMenu(event)" title="Filtrer par statut" aria-label="Filtrer par statut" aria-expanded="' + (statusFilterOpen ? 'true' : 'false') + '">' + listIcon + (statusFilter ? '<span>' + E(statusFilter) + '</span>' : '') + '</button>';
  const filterMenu = !kp && statusFilterOpen ? '<div class="row-menu status-filter-menu" style="top:' + statusFilterOpen.top + 'px;right:' + statusFilterOpen.right + 'px" onclick="event.stopPropagation()">' +
    '<button type="button" class="row-menu-item' + (!statusFilter ? ' is-selected' : '') + '" onclick="setStatusFilter(\'\')"><span>Tous les statuts</span><span class="menu-count">' + vehicles.length + '</span></button>' +
    STATUTS.map(st => '<button type="button" class="row-menu-item' + (statusFilter === st ? ' is-selected' : '') + '" onclick="setStatusFilter(\'' + st + '\')">' + statutBadge(st) + '<span class="menu-count">' + counts[st] + '</span></button>').join('') +
    '</div>' : '';
  const statusTarget = !kp && statusMenu ? vf(statusMenu.id) : null;
  const rowStatusMenu = statusTarget ? '<div class="row-menu status-row-menu" style="top:' + statusMenu.top + 'px;right:' + statusMenu.right + 'px" onclick="event.stopPropagation()">' +
    STATUTS.map(st => '<button type="button" class="row-menu-item' + (statusTarget.st === st ? ' is-selected' : '') + '" onclick="setVehicleStatus(\'' + statusTarget.id + '\',\'' + st + '\')">' + statutBadge(st) + '</button>').join('') +
    '</div>' : '';
  const menuIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const editSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const delSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
  const menuTarget = !kp && rowMenu ? vf(rowMenu.id) : null;
  const menu = menuTarget ? '<div class="row-menu" style="top:' + rowMenu.top + 'px;right:' + rowMenu.right + 'px" onclick="event.stopPropagation()">' +
    '<button type="button" class="row-menu-item" onclick="ed=\'' + menuTarget.id + '\';rowMenu=null;vehicleFormOpen=true;R()">' + editSvg + '<span>Modifier</span></button>' +
    '<button type="button" class="row-menu-item is-danger' + (dl === menuTarget.id ? ' is-confirm' : '') + '" onclick="dv(\'' + menuTarget.id + '\')">' + delSvg + '<span>' + (dl === menuTarget.id ? 'Confirmer ?' : 'Supprimer') + '</span></button>' +
    '</div>' : '';
  return '<div class="k">' +
    '<div class="kpi-card kpi-total' + (!kp ? ' is-active' : '') + '" onclick="closeDashMenus();kp=null;R()"><span class="kpi-label">Tous les véhicules</span><b>' + vehicles.length + '</b></div>' +
    statusKpi('Actif', 'kpi-ok') +
    statusKpi('Non actif', 'kpi-muted') +
    statusKpi('En panne', 'kpi-danger') +
    '<div class="kpi-card kpi-warn' + (kp === 'wa' ? ' is-active' : '') + '" onclick="closeDashMenus();kp=kp===\'wa\'?null:\'wa\';R()"><span class="kpi-label">À renouveler (≤ 20 j)</span><b>' + (al.length - ex) + '</b></div>' +
    '<div class="kpi-card kpi-danger' + (kp === 'er' ? ' is-active' : '') + '" onclick="closeDashMenus();kp=kp===\'er\'?null:\'er\';R()"><span class="kpi-label">Expirés</span><b>' + ex + '</b></div>' +
    '</div>' + statusCard() + kl(al) +
    '<div class="c" style="display:' + (kp ? 'none' : 'block') + '"><div class="card-head"><h2>Tous les véhicules <span class="count-pill">' + list.length + '</span></h2><div class="card-actions"><input id="q" class="search-input" type="search" autocomplete="off" placeholder="Rechercher : matricule, chauffeur…" value="' + E(q) + '" oninput="sq(this)">' + statusFilterBtn + sortSel + exportBtn('exportVehiclesExcel()', !list.length, 'Exporter la liste des véhicules en Excel') + '<button class="p" onclick="ed=null;closeDashMenus();vehicleFormOpen=true;R()">Ajouter un véhicule</button></div></div>' + (vehicles.length ? (list.length ? '<div class="sc"><table class="fleet-table"><tr><th>Matricule</th><th>Type</th><th>Filiale</th><th>Chauffeur</th><th>Statut</th><th>Visite tech.</th><th>Assurance</th><th>Taxe / vignette</th><th>Carte d’exploit.</th><th></th></tr>' +
      list.map(v => '<tr class="' + (urg(v) < 0 ? 'row-er' : urg(v) <= 20 ? 'row-wa' : '') + '"><td><button class="s plate-btn" onclick="openVehicleFiche(\'' + v.id + '\')">' + E(v.m) + '</button></td><td><span class="type-text">' + E(v.t) + '</span></td><td><span class="tag">' + E(v.b) + '</span></td><td>' + dc(v.c) + '</td><td><button type="button" class="b ' + statutBadgeClass(v.st) + ' status-badge-btn' + (statusMenu && statusMenu.id === v.id ? ' is-open' : '') + '" onclick="toggleRowStatusMenu(event,\'' + v.id + '\')" title="Changer le statut" aria-expanded="' + (statusMenu && statusMenu.id === v.id ? 'true' : 'false') + '">' + E(normalizeStatut(v.st)) + '</button></td><td>' + badge(v.vt, v.vt0) + '</td><td>' + badge(v.as, v.as0) + '</td><td>' + badge(v.tx, v.tx0) + '</td><td>' + (v.t === 'Camion' ? badge(v.ci, v.ci0) : '<span class="no">—</span>') + '</td><td><button type="button" class="s icon-action row-menu-btn' + (rowMenu && rowMenu.id === v.id ? ' is-open' : '') + '" onclick="toggleRowMenu(event,\'' + v.id + '\')" title="Options" aria-label="Options" aria-expanded="' + (rowMenu && rowMenu.id === v.id ? 'true' : 'false') + '">' + menuIcon + '</button></td></tr>').join('') + '</table></div><div class="m table-legend"><span class="legend-dot is-wa"></span> Orange : 20 jours ou moins <span class="legend-sep">·</span> <span class="legend-dot is-er"></span> Rouge : expiré <span class="legend-sep">·</span> Trié par : ' + E(sortLabel.toLowerCase()) + '</div>' : '<div class="m">Aucun véhicule pour ce filtre.</div>') : '<div class="m">Aucun véhicule. Ajoutez-en depuis le bouton ci-dessus.</div>') + '</div>' + menu + filterMenu + rowStatusMenu
}
const docExportStatus = d => { const n = days(d); if (n === null) return '—'; return n < 0 ? 'Expiré (' + (-n) + ' j)' : n === 0 ? 'Aujourd’hui' : n <= 20 ? 'À renouveler (' + n + ' j)' : 'Valide (' + n + ' j)' };
function xlsxColName(index) { let s = ''; for (let n = index + 1; n > 0;) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26) } return s }
function buildXlsx(sheetName, rows) {
  const enc = new TextEncoder();
  const xmlEsc = v => String(v == null ? '' : v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const colCount = rows[0]?.length || 1;
  const widths = Array.from({ length: colCount }, (_, c) => Math.min(38, Math.max(12, ...rows.map(r => String(r[c] ?? '').length)) + 3));
  const colsXml = '<cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>';
  const cellXml = (val, ci, ri) => { const ref = xlsxColName(ci) + (ri + 1); if (ri > 0 && typeof val === 'number' && Number.isFinite(val)) return '<c r="' + ref + '" s="0"><v>' + val + '</v></c>'; return '<c r="' + ref + '" t="inlineStr" s="' + (ri === 0 ? 1 : 0) + '"><is><t xml:space="preserve">' + xmlEsc(val) + '</t></is></c>' };
  const rowsXml = rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((val, ci) => cellXml(val, ci, ri)).join('') + '</row>').join('');
  const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + colsXml + '<sheetData>' + rowsXml + '</sheetData></worksheet>';
  const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs></styleSheet>';
  const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xmlEsc(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const entries = [
    ['[Content_Types].xml', enc.encode(contentTypes)],
    ['_rels/.rels', enc.encode(rootRels)],
    ['xl/workbook.xml', enc.encode(workbookXml)],
    ['xl/_rels/workbook.xml.rels', enc.encode(workbookRels)],
    ['xl/styles.xml', enc.encode(stylesXml)],
    ['xl/worksheets/sheet1.xml', enc.encode(sheetXml)]
  ];
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++)c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTable[i] = c }
  const crc32 = buf => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++)c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 };
  const locals = [], centrals = []; let offset = 0;
  for (const [name, data] of entries) {
    const nb = enc.encode(name), crc = crc32(data), lh = new Uint8Array(30 + nb.length), lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, nb.length, true);
    lh.set(nb, 30); locals.push(lh, data);
    const ch = new Uint8Array(46 + nb.length), cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, offset, true);
    ch.set(nb, 46); centrals.push(ch); offset += lh.length + data.length;
  }
  const cSize = centrals.reduce((s, a) => s + a.length, 0), eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cSize, true); ev.setUint32(16, offset, true);
  return new Blob([...locals, ...centrals, eocd], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function exportVehiclesExcel(customList, label) {
  const list = customList || sortVehicles(vs().filter(vm));
  if (!list.length) return;
  const rows = [
    ['Matricule', 'Type', 'Filiale', 'Chauffeur', 'Téléphone', 'Statut', 'Visite technique', 'Statut visite', 'Assurance', 'Statut assurance', 'Taxe / vignette', 'Statut taxe', 'Carte d’exploitation', 'Statut carte'],
    ...list.map(v => {
      const drv = dd(v.c), isTruck = v.t === 'Camion';
      return [v.m, v.t, v.b, v.c || '', drv && drv.p ? drv.p : '', normalizeStatut(v.st), fmt(v.vt), docExportStatus(v.vt), fmt(v.as), docExportStatus(v.as), fmt(v.tx), docExportStatus(v.tx), isTruck ? fmt(v.ci) : '—', isTruck ? docExportStatus(v.ci) : '—'];
    })
  ];
  const suffix = (fb ? '-' + slug(fb) : '') + (label ? '-' + slug(label) : '');
  downloadXlsx('flotte-vehicules' + suffix + '-' + todayISO() + '.xlsx', label || 'Véhicules', rows);
}
function exportStatusVehiclesExcel() {
  if (!kp || !kp.startsWith('st:')) return;
  const st = kp.slice(3);
  exportVehiclesExcel(sortVehicles(vs().filter(v => normalizeStatut(v.st) === st)), st);
}
const vm = v => (!statusFilter || normalizeStatut(v.st) === statusFilter) && (!q || (v.m + ' ' + (v.c || '') + ' ' + v.t + ' ' + v.b + ' ' + normalizeStatut(v.st)).toLowerCase().includes(q.toLowerCase()));
function sq(e) { q = e.value; R(); const i = $('#q'); if (i) { i.focus(); i.setSelectionRange(q.length, q.length) } }
const dk = l => (DOCS.find(x => x[1] === l) || [''])[0];
async function rs(id, k) {
  const b = $('#rd1').value;
  if (!b) { $('#e3').textContent = 'La date de fin est obligatoire.'; return }
  const columns = { vt: ['visite_fin', 'visite_debut'], as: ['assurance_fin', 'assurance_debut'], tx: ['taxe_fin', 'taxe_debut'], ci: ['carte_fin', 'carte_debut'] }[k];
  const result = await save(() => updateOne('vehicules', id, { [columns[0]]: b, [columns[1]]: null }), 'Renouvellement'); if (!result.ok) return;
  const v = vf(id); v[k] = b; v[k + '0'] = ''; rn = null; R()
}
const tel = n => { const d = dd(n); return d && d.p ? '<a href="tel:' + E(d.p.replace(/[^\d+]/g, '')) + '">' + E(d.p) + '</a>' : '<span class="no">—</span>' };
async function setVehicleStatus(id, statut) {
  const v = vf(id), next = normalizeStatut(statut);
  statusMenu = null;
  if (!v || v.st === next) { R(); return }
  const result = await save(() => updateOne('vehicules', id, { statut: next }), 'Mise à jour du statut');
  if (!result.ok) return;
  v.st = normalizeStatut(result.data.statut); R();
}
function statusCard() {
  if (!kp || !kp.startsWith('st:')) return '';
  const st = kp.slice(3), L = sortVehicles(vs().filter(v => normalizeStatut(v.st) === st));
  return '<div class="c"><div class="card-head"><h2>Véhicules · ' + E(st) + ' <span class="count-pill">' + L.length + '</span></h2><div class="card-actions">' + exportBtn('exportStatusVehiclesExcel()', !L.length, 'Exporter la liste ' + st + ' en Excel') + '<button class="s" onclick="kp=null;R()">Retour à tous les véhicules</button></div></div>' +
    (L.length ? '<div class="sc"><table><tr><th>Matricule</th><th>Type</th><th>Filiale</th><th>Chauffeur</th><th>Téléphone</th><th>Statut</th><th>Changer le statut</th></tr>' +
      L.map(v => '<tr><td><button class="s plate-btn" onclick="openVehicleFiche(\'' + v.id + '\')">' + E(v.m) + '</button></td><td><span class="type-text">' + E(v.t) + '</span></td><td><span class="tag">' + E(v.b) + '</span></td><td>' + dc(v.c) + '</td><td>' + tel(v.c) + '</td><td>' + statutBadge(v.st) + '</td><td>' + statusButtons(v) + '</td></tr>').join('') +
      '</table></div>' : '<div class="m">Aucun véhicule avec ce statut.</div>') + '</div>';
}
function kl(al) {
  if (kp !== 'wa' && kp !== 'er') return ''; const L = al.filter(a => kp === 'er' ? a.n < 0 : a.n >= 0);
  return '<div class="c"><div class="card-head"><h2>' + (kp === 'er' ? 'Documents expirés' : 'À renouveler (20 jours ou moins)') + ' <span class="count-pill">' + L.length + '</span></h2><button class="s" onclick="kp=null;R()">Retour à tous les véhicules</button></div>' + (L.length ? '<div class="sc"><table><tr><th>Matricule</th><th>Filiale</th><th>Chauffeur</th><th>Téléphone</th><th>Document</th><th>Échéance</th><th></th></tr>' + L.map(a => '<tr><td><button class="s plate-btn" onclick="openVehicleFiche(\'' + a.v.id + '\')">' + E(a.v.m) + '</button></td><td><span class="tag">' + E(a.v.b) + '</span></td><td>' + dc(a.v.c) + '</td><td>' + tel(a.v.c) + '</td><td>' + E(a.d) + '</td><td>' + badge(a.date, a.s) + '</td><td><button class="s" onclick="rn=\'' + a.v.id + '|' + dk(a.d) + '\';R()">Renouveler</button></td></tr>' + (rn === a.v.id + '|' + dk(a.d) ? '<tr class="renew-row"><td colspan="7"><div class="g"><label>Date fin (nouvelle échéance)<input type="date" id="rd1"></label></div><div class="renew-actions"><button class="p" onclick="rs(\'' + a.v.id + '\',\'' + dk(a.d) + '\')">Enregistrer</button> <button onclick="rn=null;R()">Annuler</button> <span class="err" id="e3"></span></div></td></tr>' : '')).join('') + '</table></div>' : '<div class="m">Aucun document.</div>') + '</div>'
}
const urg = v => Math.min(...docsOf(v).map(d => { const n = days(d[1]); return n === null ? 99999 : n }));
function Veh() {
  const v = ed ? vf(ed) || {} : {};
  const defaultYearEnd = new Date().getFullYear() + '-12-31';
  const f = '<dialog id="vehicleDialog" class="driver-dialog vehicle-dialog" oncancel="vehicleFormOpen=false;ed=null;R()"><h2>' + (ed ? 'Modifier le véhicule' : 'Ajouter un véhicule') + '</h2><div class="g vehicle-fields">' +
    '<label>Matricule<input id="m" value="' + E(v.m) + '"></label>' +
    '<label>Type<select id="t" onchange="tg()">' + opt(T, v.t) + '</select></label>' +
    '<label>Filiale<select id="b">' + opt(B, v.b || fb) + '</select></label>' +
    '<label>Chauffeur<input id="c" type="search" list="drivers" autocomplete="off" placeholder="Rechercher un chauffeur" value="' + E(v.c) + '"><datalist id="drivers">' + S.d.map(x => '<option value="' + E(x.n) + '">').join('') + (v.c && !S.d.some(x => x.n === v.c) ? '<option value="' + E(v.c) + '">' : '') + '</datalist></label>' +
    '<label>Statut<select id="st">' + opt(STATUTS, normalizeStatut(v.st)) + '</select></label>' +
    '<label>Visite technique - Date fin<input type="date" id="vt" value="' + E(v.vt) + '"></label>' +
    '<label>Assurance - Date fin<input type="date" id="as" value="' + E(v.as || (ed ? '' : defaultYearEnd)) + '"></label>' +
    '<label>Taxe / vignette - Date fin<input type="date" id="tx" value="' + E(v.tx || (ed ? '' : defaultYearEnd)) + '"></label>' +
    '<label id="cil">Carte d’exploitation - Date fin<input type="date" id="ci" value="' + E(v.ci) + '"></label></div>' +
    '<div class="driver-actions"><button class="p" onclick="sv()">' + (ed ? 'Enregistrer' : 'Ajouter') + '</button> <button type="button" onclick="vehicleFormOpen=false;ed=null;R()">Annuler</button></div><div class="err" id="e"></div></dialog>';
  return f
}
function tg() { const t = $('#t'), l = $('#cil'); if (t && l) l.style.display = t.value === 'Camion' ? '' : 'none' }
async function sv() {
  const g = i => { const el = $('#' + i); return el ? el.value.trim() : '' }; const m = g('m');
  if (!m) { $('#e').textContent = 'Le matricule est obligatoire.'; return }
  if (S.v.some(x => x.m.toLowerCase() === m.toLowerCase() && x.id !== ed)) { $('#e').textContent = 'Ce matricule existe déjà.'; return }
  const current = ed ? vf(ed) : null;
  for (const k of ['vt', 'as', 'tx', 'ci']) { const start = current ? current[k + '0'] : ''; if (start && g(k) && g(k) < start) { $('#e').textContent = 'La date de fin doit être après la date de début.'; return } }
  const o = { m, t: g('t'), b: g('b'), c: g('c'), st: normalizeStatut(g('st')), vt: g('vt'), as: g('as'), tx: g('tx'), ci: g('t') === 'Camion' ? g('ci') : '', vt0: current ? current.vt0 : '', as0: current ? current.as0 : '', tx0: current ? current.tx0 : '', ci0: current && g('t') === 'Camion' ? current.ci0 : '' };
  const chauffeur_id = driverIdFor(o.c); if (o.c && !chauffeur_id) { $('#e').textContent = 'Le chauffeur sélectionné est introuvable. Ajoutez-le dans l’onglet Chauffeurs.'; return }
  const row = vehicleRow(o, chauffeur_id), id = ed, result = await save(() => id ? updateOne('vehicules', id, row) : insertOne('vehicules', row), 'Enregistrement du véhicule', '#e'); if (!result.ok) return;
  if (id) Object.assign(vf(id), appVehicle(result.data)); else S.v.push(appVehicle(result.data));
  ed = null; vehicleFormOpen = false; R()
}
async function dv(id) {
  if (dl !== id) { dl = id; R(); return }
  const result = await save(() => deleteOne('vehicules', id), 'Suppression du véhicule'); if (!result.ok) return;
  S.v = S.v.filter(x => x.id !== id); S.r = S.r.filter(x => x.v !== id); S.f = S.f.filter(x => x.v !== id); dl = null; rowMenu = null; R()
}
const expandBtn = section => '<button type="button" class="s icon-action" onclick="ficheSection=\'' + section + '\';R();scrollTo(0,0)" title="Ouvrir en pleine page" aria-label="Ouvrir en pleine page"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></button>';
function openFicheSection(event, section) {
  if (event && event.target && event.target.closest('button,a,input,select,label')) return;
  ficheSection = section; R(); scrollTo(0, 0);
}
function Rep(full = false) {
  if (!S.v.length) return '<div class="c m">Ajoutez d’abord un véhicule.</div>';
  const r = edr ? S.r.find(x => x.id === edr) || {} : {};
  const dialog = repairFormOpen ? '<dialog id="repairDialog" class="driver-dialog" oncancel="repairFormOpen=false;edr=null;R()"><h2>' + (edr ? 'Modifier la réparation' : 'Nouvelle fiche de réparation') + '</h2><div class="g single-col-fields">' +
    '<label>Date de réparation<input type="date" id="rd" value="' + E(r.d) + '"></label><label>Réparation effectuée<input id="rp" value="' + E(r.p) + '"></label>' +
    '<label>N° pièce<input id="rnum" placeholder="N° ..." value="' + E(r.n) + '"></label>' +
    '<label>Montant (DT)<input type="number" step="0.001" min="0" id="rm" value="' + E(r.m) + '"></label>' +
    '<label>Observation<input id="ro" value="' + E(r.o) + '"></label></div><div class="driver-actions"><button class="p" onclick="sr()">' + (edr ? 'Enregistrer' : 'Ajouter') + '</button> <button type="button" onclick="repairFormOpen=false;edr=null;R()">Annuler</button></div><div class="err" id="e"></div></dialog>' : '';
  const L = S.r.filter(x => x.v === cur).sort((a, b) => b.d.localeCompare(a.d));
  const tot = L.reduce((s, x) => s + (Number(x.m) || 0), 0);
  const cardAttrs = full ? 'class="c"' : 'class="c fiche-preview-card" onclick="openFicheSection(event,\'rep\')" title="Cliquer pour ouvrir en pleine page"';
  return '<div ' + cardAttrs + '><div class="section-head"><h2>Historique <span class="count-pill">' + L.length + '</span></h2><div class="section-meta"><span class="summary-pill">Total : <b>' + money(tot) + ' DT</b></span>' + exportBtn('exportRepairsExcel()', !L.length, 'Exporter l’historique en Excel') + '<button type="button" class="p" onclick="edr=null;dl=null;repairFormOpen=true;R()">Ajouter une réparation</button>' + (full ? '' : expandBtn('rep')) + '</div></div>' +
    (L.length ? '<div class="sc"><table><tr><th>Date</th><th>Véhicule</th><th>Pièces neuves</th><th>N° pièce</th><th>Montant</th><th>Observation</th><th></th></tr>' +
      L.map(x => '<tr><td>' + fmt(x.d) + '</td><td>' + E(vn(x.v)) + '</td><td>' + E(x.p) + '</td><td>' + E(x.n) + '</td><td>' + money(x.m) + '</td><td>' + E(x.o) + '</td><td style="white-space:nowrap"><button class="s" onclick="edr=\'' + x.id + '\';dl=null;repairFormOpen=true;R()">Modifier</button> <button class="s" onclick="xr(\'' + x.id + '\',\'r\')">' + (dl === x.id ? 'Confirmer ?' : 'Suppr.') + '</button></td></tr>').join('') + '</table></div>' : '<div class="m">Aucune réparation.</div>') + '</div>' + dialog
}
function exportRepairsExcel() {
  const L = S.r.filter(x => x.v === cur).sort((a, b) => b.d.localeCompare(a.d));
  if (!L.length) return;
  const rows = [
    ['Date', 'Véhicule', 'Pièces neuves', 'N° pièce', 'Montant (DT)', 'Observation'],
    ...L.map(x => [fmt(x.d), vn(x.v), x.p || '', x.n || '', x.m === '' || x.m == null ? '' : Number(x.m), x.o || ''])
  ];
  downloadXlsx('historique-' + slug(vn(cur)) + '-' + todayISO() + '.xlsx', 'Historique', rows);
}
async function sr() {
  const g = i => { const el = $('#' + i); return el ? el.value.trim() : '' };
  const vid = cur;
  if (!g('rd')) { $('#e').textContent = 'La date est obligatoire.'; return }
  let montant;
  try { montant = nullNumber(g('rm')) } catch (err) { $('#e').textContent = err.message; return }
  if (montant !== null && montant < 0) { $('#e').textContent = 'Le montant doit être positif ou nul.'; return }
  const id = edr, row = { vehicule_id: vid, date_reparation: g('rd'), pieces: nullIfBlank(g('rp')), num_piece: nullIfBlank(g('rnum')), montant, observation: nullIfBlank(g('ro')) };
  const result = await save(() => id ? updateOne('reparations', id, row) : insertOne('reparations', row), id ? 'Modification de la réparation' : 'Ajout de la réparation', '#e'); if (!result.ok) return;
  const x = result.data, mapped = { id: String(x.id), v: String(x.vehicule_id), d: isoDate(x.date_reparation), p: blank(x.pieces), n: blank(x.num_piece), m: blank(x.montant), o: blank(x.observation) };
  if (id) Object.assign(S.r.find(item => item.id === id) || {}, mapped); else S.r.push(mapped);
  edr = null; repairFormOpen = false; R()
}
async function xr(id, k) {
  if (dl !== id) { dl = id; R(); return }
  const tables = { r: 'reparations', f: 'carburant', d: 'chauffeurs' }, table = tables[k];
  let fuelLinkUpdate = null;
  if (k === 'f') {
    const deleted = S.f.find(x => x.id === id);
    if (deleted) {
      const asc = S.f.filter(x => x.v === deleted.v).sort((a, b) => a.mo.localeCompare(b.mo));
      const idx = asc.findIndex(x => x.id === id);
      const prev = idx > 0 ? asc[idx - 1] : null, next = idx >= 0 && idx < asc.length - 1 ? asc[idx + 1] : null;
      if (prev && next && next.i0 !== '' && next.i0 != null && deleted.i1 !== '' && deleted.i1 != null && Number(next.i0) === Number(deleted.i1)) {
        fuelLinkUpdate = { next, index_debut: Number(prev.i1) };
      }
    }
  }
  const result = await save(async () => {
    if (k === 'd') {
      await request('/api/data/vehicules/by-chauffeur/' + encodeURIComponent(id), { method: 'PATCH' });
    }
    await deleteOne(table, id);
    if (fuelLinkUpdate) {
      await updateOne('carburant', fuelLinkUpdate.next.id, { index_debut: fuelLinkUpdate.index_debut });
    }
    return true;
  }, 'Suppression'); if (!result.ok) return;
  if (k === 'd') { const driver = S.d.find(x => x.id === id); S.v.forEach(v => { if (driver && v.c === driver.n) v.c = '' }) }
  if (fuelLinkUpdate) fuelLinkUpdate.next.i0 = String(fuelLinkUpdate.index_debut);
  S[k] = S[k].filter(x => x.id !== id); dl = null; R()
}
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
const fuelDate = mo => mo ? String(mo).slice(0, 10) : '';
const fuelMonth = mo => mo ? String(mo).slice(0, 7) : '';
const fmtFuelMonth = mo => {
  const m = fuelMonth(mo);
  return /^\d{4}-\d{2}$/.test(m) ? m.slice(5, 7) + '/' + m.slice(0, 4) : (mo || '—');
};
const fmtFuelDate = mo => {
  const d = fuelDate(mo);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? fmt(d) : fmtFuelMonth(mo);
};
const inFuelMonth = x => !fMonth || fuelMonth(x.mo) === fMonth;
const filteredFuel = () => {
  const asc = S.f.filter(x => x.v === cur).sort((a, b) => a.mo.localeCompare(b.mo));
  const withPeriod = asc.map((x, i) => {
    const next = i < asc.length - 1 ? asc[i + 1] : null;
    const standalone = !next && i === 0 && x.i0 !== '' && x.i0 != null && x.i1 !== '' && x.i1 != null;
    const i0 = next ? x.i1 : (standalone ? x.i0 : '');
    const i1 = next ? next.i1 : x.i1;
    const k = (i0 !== '' && i0 != null && i1 !== '' && i1 != null && (next || standalone)) ? Number(i1) - Number(i0) : null;
    const p = next
      ? fmtFuelDate(x.mo) + ' → ' + fmtFuelDate(next.mo)
      : (standalone ? fmtFuelDate(x.mo) + ' → ' + fmtFuelDate(x.mo) : fmtFuelDate(x.mo));
    return { x, m: fmtFuelMonth(x.mo), p, i0, i1, km: k };
  });
  return withPeriod.filter(item => inFuelMonth(item.x)).reverse();
};
function fuelContext(vid) {
  const last = S.f.filter(x => x.v === vid && x.i1 !== '' && x.i1 != null).sort((a, b) => b.mo.localeCompare(a.mo))[0] || null;
  return { last, isFirst: !last, startIdx: last ? last.i1 : '' };
}
function updateLitresPreview() {
  const el = $('#litresPreview'); if (!el) return;
  const m = Number($('#fm')?.value), p = Number($('#fa')?.value);
  el.textContent = m > 0 && p > 0 ? ' · ' + money(m / p) + ' L' : '';
}
const fmtIdx = v => (v === '' || v == null) ? '—' : Math.round(Number(v)).toLocaleString('fr-FR');
function rawUnitPrice(x) {
  return Number(x.l) > 0 && x.a !== '' && x.a != null ? String(Number((Number(x.a) / Number(x.l)).toFixed(3))) : '';
}
function parseFuelPrice(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  const price = Number(s);
  if (!Number.isFinite(price) || price <= 0 || price > 999999999.999 ||
      Math.abs(price - Number(price.toFixed(3))) > 1e-9) {
    throw new Error('Le prix par litre doit être positif et comporter au plus 3 décimales.');
  }
  return price;
}
function fuelPriceCell(x, vehicle) {
  const hasAmount = Number(x.a) > 0;
  if (!hasAmount) return unitPrice(x);
  if (currentRole === 'viewer') return unitPrice(x);
  const hasLitres = Number(x.l) > 0;
  if (!hasLitres || editFuelPriceId === x.id) {
    const val = editFuelPriceId === x.id ? rawUnitPrice(x) : (vehicle && vehicle.pl ? vehicle.pl : '');
    return '<span class="fuel-price-cell"><input type="number" step="0.001" min="0.001" max="999999999.999" inputmode="decimal" class="fuel-price-input" id="fp-' + E(x.id) + '" data-fuel-id="' + E(x.id) + '" value="' + E(val) + '" placeholder="Prix/L"><button type="button" class="s" onclick="saveFuelRowPrice(\'' + x.id + '\')">OK</button>' + (editFuelPriceId === x.id ? '<button type="button" class="s" onclick="editFuelPriceId=null;R()" title="Annuler">×</button>' : '') + '</span>';
  }
  return '<span class="fuel-price-cell"><span>' + unitPrice(x) + '</span><button type="button" class="s" onclick="editFuelPriceId=\'' + x.id + '\';R()" title="Modifier le prix par litre">Modifier</button></span>';
}
async function saveFuelRowPrice(id) {
  const x = S.f.find(item => item.id === id);
  if (!x || !(Number(x.a) > 0)) return;
  let price;
  try {
    price = parseFuelPrice($('#fp-' + id)?.value);
  } catch (err) {
    setStatus(err.message);
    return;
  }
  if (price === null) { setStatus('Le prix par litre est obligatoire.'); return }
  const litres = Number((Number(x.a) / price).toFixed(3));
  const v = vf(x.v);
  const shouldSetVehiclePrice = Boolean(v && (v.pl === '' || v.pl == null));
  const result = await save(async () => {
    const updatedFuel = await updateOne('carburant', id, { litres });
    if (shouldSetVehiclePrice) await updateOne('vehicules', v.id, { prix_litre: price });
    return updatedFuel;
  }, 'Enregistrement du prix par litre');
  if (!result.ok) return;
  x.l = blank(result.data.litres);
  if (shouldSetVehiclePrice) v.pl = String(price);
  editFuelPriceId = null;
  R();
}
async function saveVehicleFuelPrice() {
  const v = vf(cur);
  if (!v) return;
  let price;
  try {
    price = parseFuelPrice($('#vehFuelPrice')?.value);
  } catch (err) {
    setStatus(err.message);
    return;
  }
  const result = await save(() => updateOne('vehicules', v.id, { prix_litre: price }), 'Enregistrement du prix par litre');
  if (!result.ok) return;
  v.pl = blank(result.data.prix_litre);
  R();
}
function Fuel(full = false) {
  if (!S.v.length) return '<div class="c m">Ajoutez d’abord un véhicule.</div>';
  const today = todayISO(), v = vf(cur);
  const { startIdx } = fuelContext(cur);
  const hint = startIdx !== '' ? 'Index précédent : ' + fmtIdx(startIdx) : 'Kilométrage actuel';
  const defaultMonth = fMonth || today.slice(0, 7);
  const defaultPrice = v && v.pl !== '' && v.pl != null ? v.pl : '';
  const dialog = fuelFormOpen ? '<dialog id="fuelDialog" class="driver-dialog" oncancel="fuelFormOpen=false;R()"><h2>Consommation</h2><div class="g fuel-fields">' +
    '<label>Mois<input type="month" id="fmo" value="' + E(defaultMonth) + '"></label>' +
    '<label>Montant (DT)<input type="number" step="0.001" min="0" id="fm" oninput="updateLitresPreview()"></label>' +
    '<label>Prix par litre (DT/L)<input type="number" step="0.001" min="0" id="fa" value="' + E(defaultPrice) + '" oninput="updateLitresPreview()"></label>' +
    '<label>Compteur<input type="number" step="1" min="1" id="fc" placeholder="' + E(hint) + '"></label></div>' +
    '<div class="m" style="margin-top:8px;font-size:12px">' + E(hint) + '<span id="litresPreview"></span></div>' +
    '<div class="driver-actions"><button class="p" onclick="sf()">Enregistrer</button> <button type="button" onclick="fuelFormOpen=false;R()">Annuler</button></div><div class="err" id="e2"></div></dialog>' : '';
  const rows = filteredFuel();
  const tl = rows.reduce((s, { x }) => s + (Number(x.l) || 0), 0), ta = rows.reduce((s, { x }) => s + (Number(x.a) || 0), 0);
  const monthControls = '<label class="period-field"><span>Mois</span><input type="month" id="fuelMonthFilter" value="' + E(fMonth) + '" onchange="fMonth=this.value;R()"></label>' + (fMonth ? '<button type="button" class="s" onclick="fMonth=\'\';R()">Tous</button>' : '');
  const priceControl = currentRole === 'viewer' ? '' : '<label class="period-field"><span>Prix/L</span><input type="number" step="0.001" min="0.001" max="999999999.999" inputmode="decimal" id="vehFuelPrice" class="fuel-price-input" value="' + E(defaultPrice) + '" placeholder="DT/L"></label><button type="button" class="s" onclick="saveVehicleFuelPrice()">OK</button>';
  const cardAttrs = full ? 'class="c"' : 'class="c fiche-preview-card" onclick="openFicheSection(event,\'fuel\')" title="Cliquer pour ouvrir en pleine page"';
  return '<div ' + cardAttrs + '><div class="section-head"><h2>Suivi consommation <span class="count-pill">' + rows.length + '</span></h2><div class="section-meta">' + monthControls + priceControl + '<span class="summary-pill">Total : <b>' + money(tl) + ' L</b> · <b>' + money(ta) + ' DT</b> · <b>' + rows.reduce((s, item) => s + (item.km || 0), 0).toLocaleString('fr-FR') + ' km</b></span>' + exportBtn('exportFuelExcel()', !rows.length, 'Exporter le suivi carburant en Excel') + '<button type="button" class="p" onclick="fuelFormOpen=true;R()">Ajouter une consommation</button>' + (full ? '' : expandBtn('fuel')) + '</div></div>' +
    (rows.length ? '<div class="sc"><table><tr><th>Mois</th><th>Période</th><th>Véhicule</th><th>Litres</th><th>Prix/L</th><th>Coût total</th><th>Index début</th><th>Compteur</th><th>Km</th><th>L/100 km</th><th></th></tr>' +
      rows.map(({ x, m, p, i0, i1, km: k }) => '<tr><td style="white-space:nowrap">' + E(m) + '</td><td style="white-space:nowrap">' + E(p) + '</td><td>' + E(vn(x.v)) + '</td><td>' + (Number(x.l) > 0 ? money(x.l) : '—') + '</td><td>' + fuelPriceCell(x, v) + '</td><td>' + (Number(x.a) > 0 ? money(x.a) : '—') + '</td><td>' + fmtIdx(i0) + '</td><td>' + fmtIdx(i1) + '</td><td>' + fmtKm(k) + '</td><td>' + fmtL100(x, k) + '</td><td><button class="s" onclick="xr(\'' + x.id + '\',\'f\')">' + (dl === x.id ? 'Confirmer ?' : 'Suppr.') + '</button></td></tr>').join('') + '</table></div>' : '<div class="m">Aucune donnée.</div>') + '</div>' + dialog
}
function exportFuelExcel() {
  const L = filteredFuel();
  if (!L.length) return;
  const rows = [
    ['Mois', 'Période', 'Véhicule', 'Litres', 'Prix/L (DT)', 'Coût total (DT)', 'Index début', 'Compteur', 'Km', 'L/100 km'],
    ...L.map(({ x, m, p, i0, i1, km: k }) => {
      const lit = Number(x.l), amt = Number(x.a);
      const up = lit > 0 && x.a !== '' && x.a != null ? Number((amt / lit).toFixed(3)) : '';
      const l100 = k > 0 && lit > 0 ? Number((lit / k * 100).toFixed(2)) : '';
      return [m, p, vn(x.v), lit > 0 ? lit : '', up, amt > 0 ? amt : '', i0 === '' || i0 == null ? '' : Math.round(Number(i0)), i1 === '' || i1 == null ? '' : Math.round(Number(i1)), k === null ? '' : Math.round(k), l100];
    })
  ];
  const suffix = fMonth ? '-' + fMonth : '';
  downloadXlsx('suivi-carburant-' + slug(vn(cur)) + suffix + '-' + todayISO() + '.xlsx', 'Suivi consommation', rows);
}
const fmtKm = k => k === null ? '—' : k.toLocaleString('fr-FR');
const fmtL100 = (x, k) => k > 0 && Number(x.l) > 0 ? money(Number(x.l) / k * 100) : '—';
const unitPrice = x => Number(x.l) > 0 && x.a !== '' && x.a != null ? money(Number(x.a) / Number(x.l)) : '—';
async function sf() {
  const g = i => { const el = $('#' + i); return el ? el.value.trim() : '' };
  const vid = cur, today = todayISO();
  const { startIdx } = fuelContext(vid);
  const index_debut = startIdx !== '' ? Number(startIdx) : null;
  if (g('fm') === '' || g('fa') === '' || g('fc') === '') { $('#e2').textContent = 'Montant, prix par litre et compteur sont obligatoires.'; return }
  let montant, prixParLitre, compteur;
  try {
    montant = nullNumber(g('fm'));
    prixParLitre = nullNumber(g('fa'));
    compteur = nullNumber(g('fc'));
  } catch (err) { $('#e2').textContent = err.message; return }
  if (montant < 0 || prixParLitre <= 0) { $('#e2').textContent = 'Le montant doit être positif ou nul et le prix par litre supérieur à 0.'; return }
  if (!Number.isInteger(compteur) || compteur < 1) { $('#e2').textContent = 'Le compteur doit être un nombre entier supérieur ou égal à 1.'; return }
  if (index_debut !== null && compteur < index_debut) { $('#e2').textContent = 'Le compteur doit être supérieur ou égal au dernier index (' + index_debut + ').'; return }
  const monthInput = g('fmo');
  const selectedMonth = /^\d{4}-\d{2}$/.test(monthInput) ? monthInput : (fMonth || today.slice(0, 7));
  const baseDate = selectedMonth === today.slice(0, 7) ? today : selectedMonth + '-01';
  const sameDateExists = S.f.some(x => x.v === vid && fuelDate(x.mo) === baseDate);
  let moisVal = sameDateExists ? baseDate + 'T' + new Date().toTimeString().slice(0, 8) : baseDate;
  if (S.f.some(x => x.v === vid && x.mo === moisVal)) moisVal = baseDate + 'T' + new Date().toISOString().slice(11, 24);
  const litres = Number((montant / prixParLitre).toFixed(3));
  const row = { vehicule_id: vid, mois: moisVal, litres, montant, index_debut, index_fin: compteur };
  const result = await save(() => insertOne('carburant', row), 'Enregistrement du carburant', '#e2'); if (!result.ok) return;
  const x = result.data, mapped = { id: String(x.id), v: String(x.vehicule_id), mo: blank(x.mois), l: blank(x.litres), a: blank(x.montant), i0: blank(x.index_debut), i1: blank(x.index_fin) };
  S.f.push(mapped); fuelFormOpen = false; R()
}
const fid = t => { const s = (t || '').trim().toLowerCase(); const v = S.v.find(x => x.m.toLowerCase() === s); return v ? v.id : '' };
const vdl = () => '<datalist id="vl">' + vs().map(v => '<option value="' + E(v.m) + '">' + E(v.b) + '</option>').join('') + '</datalist>';
const dd = n => S.d.find(x => x.n === n);
function dc(n) {
  if (!n) return '<span class="no">—</span>'; const d = dd(n); if (!d) return E(n);
  return '<button class="s driver-pill" onclick="op=op===\'' + d.id + '\'?null:\'' + d.id + '\';R()">' + E(n) + '</button>' + (op === d.id ? '<div class="m driver-phone"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg> ' + (d.p ? '<a href="tel:' + E(d.p.replace(/[^\d+]/g, '')) + '">' + E(d.p) + '</a>' : 'pas de numéro') + '</div>' : '')
}
const driverAccount = id => driverAccess.find(account => String(account.chauffeur_id) === String(id));
const COMMON_DRIVER_PASSWORDS = ['12345678', 'password', 'azerty123'];
function driverPasswordStrength(password) {
  if (!password) return 'Minimum 8 caractères. Évitez les mots de passe courants.';
  if (COMMON_DRIVER_PASSWORDS.includes(password.toLowerCase())) return 'Trop courant : choisissez un autre mot de passe.';
  if (password.length < 8) return 'Faible · 8 caractères minimum.';
  const score = [
    password.length >= 12,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^a-zA-Z0-9]/.test(password)
  ].filter(Boolean).length;
  return score >= 3 ? 'Fort' : score >= 2 ? 'Correct' : 'Faible · ajoutez des caractères variés.';
}
function showDriverPasswordStrength() {
  const hint = $('#accessPasswordStrength'), input = $('#accessPassword');
  if (hint && input) hint.textContent = driverPasswordStrength(input.value);
}
function generateDriverPassword() {
  const words = ['Nuage', 'Panda', 'Bateau', 'Maman', 'Tasse', 'Ruche', 'Nacre', 'Barque', 'Canard', 'Cabane', 'Banane', 'Carafe', 'Sauna', 'Rame', 'Ecran', 'Ananas', 'Terre', 'Herbe', 'Vague', 'Pave', 'Bague', 'Sacre', 'Vache', 'Vanne', 'Marne', 'Cendre', 'Brume', 'Aube', 'Mousse', 'Robe', 'Cave', 'Arbre'];
  const cryptoApi = window.crypto;
  if (!cryptoApi || !cryptoApi.getRandomValues) { accessError = 'Génération indisponible sur cet appareil.'; R(); return }
  const random = new Uint32Array(3);
  cryptoApi.getRandomValues(random);
  const word = words[random[0] % words.length] + words[random[1] % words.length];
  let number = random[2], digits = '';
  for (let index = 0; index < 3; index++) { digits += String(number % 8 + 2); number = Math.floor(number / 8) }
  const input = $('#accessPassword');
  if (input) input.value = word + digits;
  accessError = '';
  showDriverPasswordStrength();
}
function openDriverAccessForm(id, action) {
  accessChauffeurId = String(id);
  accessFormAction = action;
  accessError = '';
  R();
}
function closeDriverAccessForm() {
  accessFormAction = null;
  accessChauffeurId = null;
  accessError = '';
  R();
}
async function saveDriverAccess(event) {
  event.preventDefault();
  const id = accessChauffeurId, password = $('#accessPassword').value;
  const isCreate = accessFormAction === 'create';
  const email = isCreate ? $('#accessEmail').value.trim() : null;
  const url = '/api/admin/chauffeurs/' + encodeURIComponent(id) + '/access' + (isCreate ? '' : '/reset');
  const body = isCreate ? { email, password } : { password };
  try {
    const result = await request(url, { method: 'POST', body });
    const chauffeur = S.d.find(driver => String(driver.id) === String(id));
    if (chauffeur) chauffeur.email = result.email;
    const account = { chauffeur_id: id, email: result.email, active: true };
    const index = driverAccess.findIndex(item => String(item.chauffeur_id) === String(id));
    if (index < 0) driverAccess.push(account); else driverAccess[index] = account;
    credentialCard = {
      name: chauffeur ? chauffeur.n : '',
      phone: chauffeur ? chauffeur.p : '',
      url: window.location.origin + '/saisie/',
      email: result.email,
      password: result.password,
      isCreate
    };
    accessFormAction = null;
    accessChauffeurId = null;
    accessError = '';
    credentialMessage = '';
    R();
  } catch (error) {
    accessError = error.message || 'Impossible d’enregistrer le mot de passe.';
    R();
  }
}
async function setDriverAccessEnabled(id, enabled) {
  const action = enabled ? 'enable' : 'disable';
  if (!enabled && !window.confirm('Désactiver cet accès ? Le chauffeur sera immédiatement déconnecté.')) return;
  try {
    const response = await request('/api/admin/chauffeurs/' + encodeURIComponent(id) + '/access/' + action, { method: 'POST' });
    const account = driverAccount(id);
    if (account) account.active = enabled;
    else if (enabled) driverAccess.push({ chauffeur_id: String(id), email: response.email, active: true });
    R();
  } catch (error) {
    setStatus('Modification de l’accès impossible : ' + (error.message || 'erreur réseau'));
  }
}
function closeCredentialCard() {
  credentialCard = null;
  credentialMessage = '';
  R();
}
async function copyDriverCredentials() {
  const card = credentialCard;
  if (!card) return;
  try {
    await navigator.clipboard.writeText('Chauffeur : ' + card.name + '\nApplication : ' + card.url + '\nE-mail : ' + card.email + '\nMot de passe : ' + card.password);
    credentialMessage = 'Identifiants copiés.';
  } catch (error) {
    credentialMessage = 'Copie impossible sur cet appareil.';
  }
  R();
}
function printDriverCredentialCard() {
  if (!credentialCard) return;
  const card = credentialCard, printWindow = window.open('', '_blank');
  if (!printWindow) { credentialMessage = 'Autorisez les fenêtres contextuelles pour imprimer la fiche.'; R(); return }
  printWindow.opener = null;
  printWindow.document.write('<!doctype html><html lang="fr"><meta charset="utf-8"><title>Accès chauffeur</title><style>body{font:16px Arial,sans-serif;max-width:520px;margin:40px auto;padding:24px;border:1px solid #bbb}h1{font-size:22px}p{line-height:1.6}.password{font-size:22px;font-weight:bold;letter-spacing:1px}</style><h1>Accès chauffeur</h1><p>Nom : ' + E(card.name) + '<br>Application : ' + E(card.url) + '<br>E-mail : ' + E(card.email) + '</p><p>Mot de passe<br><span class="password">' + E(card.password) + '</span></p>');
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}
function Drv() {
  const d = edd ? S.d.find(x => x.id === edd) || {} : {};
  const fields = '<div class="g driver-fields"><label>Nom<input id="dn" value="' + E(d.n) + '"></label><label>Numéro de téléphone<input id="dp" type="tel" value="' + E(d.p) + '"></label><label>E-mail<input id="de" type="email" autocomplete="email" value="' + E(d.email) + '"></label></div>';
  const actions = '<div class="driver-actions"><button class="p" onclick="sd()">' + (edd ? 'Enregistrer' : 'Ajouter') + '</button> <button type="button" onclick="driverFormOpen=false;edd=null;R()">Annuler</button></div><div class="err" id="e"></div>';
  const dialog = driverFormOpen ? '<dialog id="driverDialog" class="driver-dialog" oncancel="driverFormOpen=false;edd=null;R()"><h2>' + (edd ? 'Modifier le chauffeur' : 'Ajouter un chauffeur') + '</h2>' + fields + actions + '</dialog>' : '';
  const L = S.d.slice().sort((a, b) => a.n.localeCompare(b.n));
  const accessForm = accessFormAction && accessChauffeurId ? (() => {
    const target = S.d.find(driver => String(driver.id) === String(accessChauffeurId)) || {};
    const targetAccount = driverAccount(accessChauffeurId);
    const creating = accessFormAction === 'create';
    const emailField = creating
      ? '<label>E-mail du chauffeur<input id="accessEmail" type="email" autocomplete="email" required value="' + E(target.email) + '"></label>'
      : '<p class="m">E-mail de connexion actuel : <b>' + E(targetAccount ? targetAccount.email : target.email) + '</b>' + (target.email && targetAccount && target.email !== targetAccount.email ? '<br>L’e-mail du chauffeur (' + E(target.email) + ') sera utilisé après la réinitialisation.' : '') + '</p>';
    return '<dialog id="accessDialog" class="driver-dialog" oncancel="closeDriverAccessForm()"><form onsubmit="saveDriverAccess(event)"><h2>' + (creating ? 'Créer l’accès chauffeur' : 'Réinitialiser le mot de passe') + '</h2>' + emailField + '<label>Mot de passe<input id="accessPassword" type="password" minlength="8" maxlength="72" autocomplete="new-password" required oninput="showDriverPasswordStrength()"></label><small class="m" id="accessPasswordStrength" aria-live="polite">Minimum 8 caractères. Évitez les mots de passe courants.</small><button type="button" class="s" onclick="generateDriverPassword()">Générer</button><div class="err">' + E(accessError) + '</div><div class="driver-actions"><button class="p" type="submit">Enregistrer</button><button type="button" onclick="closeDriverAccessForm()">Annuler</button></div></form></dialog>';
  })() : '';
  const credentials = credentialCard ? '<dialog id="credentialDialog" class="driver-dialog credential-dialog" oncancel="closeCredentialCard()"><h2>' + (credentialCard.isCreate ? 'Accès chauffeur créé' : 'Mot de passe réinitialisé') + '</h2><p><b>' + E(credentialCard.name) + '</b></p><p>Application : <a href="' + E(credentialCard.url) + '">' + E(credentialCard.url) + '</a><br>E-mail : ' + E(credentialCard.email) + '<br>Mot de passe : <strong>' + E(credentialCard.password) + '</strong></p><p class="m">Ce mot de passe ne sera plus affichable. Utilisez Réinitialiser pour en définir un nouveau.</p><div class="driver-actions"><button type="button" class="s" onclick="copyDriverCredentials()">Copier</button><button type="button" class="s" onclick="printDriverCredentialCard()">Imprimer la fiche</button>' + (credentialCard.phone ? '<a class="s" href="https://wa.me/' + E(credentialCard.phone.replace(/\D/g, '')) + '" target="_blank" rel="noopener noreferrer">WhatsApp</a>' : '') + '<button type="button" onclick="closeCredentialCard()">Fermer</button></div><div class="m" aria-live="polite">' + E(credentialMessage) + '</div></dialog>' : '';
  return '<div class="c"><div class="card-head"><h2>Chauffeurs <span class="count-pill">' + L.length + '</span></h2><div class="card-actions">' + exportBtn('exportDriversExcel()', !L.length, 'Exporter la liste des chauffeurs en Excel') + '<button class="p" onclick="edd=null;driverFormOpen=true;R()">Ajouter un chauffeur</button></div></div>' + (L.length ? '<div class="sc"><table><tr><th>Nom</th><th>Numéro</th><th>E-mail</th><th>Véhicule(s)</th>' + (currentRole === 'admin' ? '<th>Accès</th>' : '') + '<th></th></tr>' + L.map(x => { const xAccount = driverAccount(x.id); return '<tr><td><b>' + E(x.n) + '</b></td><td>' + (x.p ? '<a href="tel:' + E(x.p.replace(/[^\d+]/g, '')) + '">' + E(x.p) + '</a>' : '<span class="no">—</span>') + '</td><td>' + (x.email ? '<a href="mailto:' + E(x.email) + '">' + E(x.email) + '</a>' : '<span class="no">—</span>') + '</td><td>' + (S.v.filter(v => v.c === x.n).map(v => '<span class="tag">' + E(v.m) + '</span>').join(' ') || '<span class="no">—</span>') + '</td>' + (currentRole === 'admin' ? '<td><span class="driver-access-status">' + (xAccount ? (xAccount.active ? 'Accès actif' : 'Accès désactivé') : 'Aucun accès') + (xAccount ? '<br>' + E(xAccount.email) : '') + '</span><br>' + (xAccount ? (xAccount.active ? '<button class="s" onclick="openDriverAccessForm(\'' + x.id + '\',\'reset\')">Réinitialiser le mot de passe</button> <button class="s" onclick="setDriverAccessEnabled(\'' + x.id + '\',false)">Désactiver</button>' : '<button class="s" onclick="openDriverAccessForm(\'' + x.id + '\',\'reset\')">Réinitialiser le mot de passe</button> <button class="s" onclick="setDriverAccessEnabled(\'' + x.id + '\',true)">Réactiver</button>') : '<button class="s" onclick="openDriverAccessForm(\'' + x.id + '\',\'create\')">Créer l’accès</button>') + '</td>' : '') + '<td style="white-space:nowrap"><button class="s" onclick="edd=\'' + x.id + '\';driverFormOpen=true;R()">Modifier</button> <button class="s" onclick="xr(\'' + x.id + '\',\'d\')">' + (dl === x.id ? 'Confirmer ?' : 'Supprimer') + '</button></td></tr>' }).join('') + '</table></div>' : '<div class="m">Aucun chauffeur.</div>') + '</div>' + dialog + accessForm + credentials
}
function exportDriversExcel() {
  const L = S.d.slice().sort((a, b) => a.n.localeCompare(b.n));
  if (!L.length) return;
  const rows = [
    ['Nom', 'Téléphone', 'E-mail', 'Véhicule(s)'],
    ...L.map(x => [x.n, x.p || '', x.email || '', S.v.filter(v => v.c === x.n).map(v => v.m).join(', ')])
  ];
  downloadXlsx('chauffeurs-' + todayISO() + '.xlsx', 'Chauffeurs', rows);
}
async function sd() {
  const g = i => $('#' + i).value.trim(); const n = g('dn');
  if (!n) { $('#e').textContent = 'Le nom est obligatoire.'; return }
  if (S.d.some(x => x.n.toLowerCase() === n.toLowerCase() && x.id !== edd)) { $('#e').textContent = 'Ce chauffeur existe déjà.'; return }
  const id = edd, row = { nom: n, telephone: nullIfBlank(g('dp')), email: nullIfBlank(g('de')) };
  const result = await save(() => id ? updateOne('chauffeurs', id, row) : insertOne('chauffeurs', row), id ? 'Modification du chauffeur' : 'Ajout du chauffeur', '#e'); if (!result.ok) return;
  if (id) { const o = S.d.find(x => x.id === id), old = o.n; S.v.forEach(v => { if (v.c === old) v.c = n }); o.n = blank(result.data.nom); o.p = blank(result.data.telephone); o.email = blank(result.data.email) } else S.d.push({ id: String(result.data.id), n: blank(result.data.nom), p: blank(result.data.telephone), email: blank(result.data.email) });
  edd = null; driverFormOpen = false; R()
}
function pick(e) { const i = fid(e.value); if (i) { cur = i; edr = null; dl = null; editFuelPriceId = null; repairFormOpen = false; fuelFormOpen = false; R(); refreshFuel() } }
function Fiche() {
  if (!S.v.length) return '<div class="c m">Ajoutez d’abord un véhicule.</div>';
  const v = vf(cur);
  const search = '<label class="fiche-search-label"><span>Rechercher un véhicule</span><input list="vl" autocomplete="off" placeholder="Tapez un matricule…" value="' + E(v ? v.m : '') + '" onchange="pick(this)">' + vdl() + '</label>';
  if (!v) return '<div class="fiche-layout"><div class="c fiche-vehicle-card is-empty">' + search + '<div class="m">Choisissez un véhicule ci-dessus, ou cliquez sur un matricule dans le tableau de bord.</div></div></div>';
  if (ficheSection === 'rep' || ficheSection === 'fuel') {
    const sectionHtml = ficheSection === 'rep' ? Rep(true) : Fuel(true);
    return '<div class="fiche-layout"><div class="c fiche-full-bar"><div class="fiche-full-left"><button type="button" class="s fiche-back-btn" onclick="ficheSection=null;R()">← Retour à la fiche</button><span class="plate-badge">' + E(v.m) + '</span><span class="tag">' + E(v.t) + '</span><span class="tag">' + E(v.b) + '</span></div>' + search + '</div><div class="fiche-full-page">' + sectionHtml + '</div></div>';
  }
  const info = '<section class="c fiche-vehicle-card"><div class="fiche-top-bar"><div class="fiche-identity"><span class="plate-badge">' + E(v.m) + '</span><div class="fiche-tags"><span class="tag">' + E(v.t) + '</span><span class="tag">' + E(v.b) + '</span></div>' + statusButtons(v) + '<div class="fiche-driver-inline"><span class="m">Chauffeur :</span>' + dc(v.c) + '</div></div><div class="fiche-top-actions">' + search + '<div class="fiche-btn-group"><button class="s" onclick="ed=\'' + v.id + '\';vehicleFormOpen=true;R()">Modifier</button> <button class="s" onclick="dv(\'' + v.id + '\')">' + (dl === v.id ? 'Confirmer ?' : 'Supprimer') + '</button></div></div></div><div class="fiche-docs-list">' + docsOf(v).map(d => '<div class="fiche-document"><span class="fiche-doc-name">' + E(d[0]) + '</span>' + badge(d[1], d[2]) + '</div>').join('') + '</div></section>';
  return '<div class="fiche-layout">' + info + '<div class="fiche-data-grid">' + Fuel(false) + Rep(false) + '</div></div>'
}
const fmtDateTime = iso => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
const actionBadge = ac => '<span class="b ' + (ac === 'Ajout' ? 'ok' : ac === 'Modification' ? 'wa' : 'er') + '">' + E(ac) + '</span>';
const filteredHistory = () => H.filter(x => {
  if (histFilter && x.ac !== histFilter && x.en !== histFilter) return false;
  if (histSearch && !(x.lb + ' ' + x.dt + ' ' + x.en + ' ' + x.ac).toLowerCase().includes(histSearch.toLowerCase())) return false;
  return true;
});
function shq(e) { histSearch = e.value; R(); const i = $('#hq'); if (i) { i.focus(); i.setSelectionRange(histSearch.length, histSearch.length) } }
function exportHistoryExcel() {
  const L = filteredHistory();
  if (!L.length) return;
  const rows = [
    ['Date & heure', 'Action', 'Type', 'Élément', 'Détails'],
    ...L.map(x => [fmtDateTime(x.at), x.ac, x.en, x.lb || '', x.dt || ''])
  ];
  downloadXlsx('historique-modifications-' + todayISO() + '.xlsx', 'Historique', rows);
}
async function xh(id) {
  if (dl !== 'h:' + id) { dl = 'h:' + id; R(); return }
  const result = await save(() => deleteOne('historique', id), 'Suppression'); if (!result.ok) return;
  H = H.filter(x => x.id !== id); dl = null; R();
}
async function clearHistory() {
  if (dl !== 'h:all') { dl = 'h:all'; R(); return }
  const result = await save(() => request('/api/data/historique', { method: 'DELETE' }), 'Suppression de l’historique'); if (!result.ok) return;
  H = []; dl = null; R();
}
function Hist() {
  const L = filteredHistory();
  const filterOpts = [['', 'Tous'], ['Ajout', 'Ajouts'], ['Modification', 'Modifications'], ['Suppression', 'Suppressions'], ['Véhicule', 'Véhicules'], ['Chauffeur', 'Chauffeurs'], ['Réparation', 'Réparations'], ['Carburant', 'Carburant']];
  const filterSel = '<select class="sort-select" aria-label="Filtrer l’historique" onchange="histFilter=this.value;R()">' + filterOpts.map(o => '<option value="' + o[0] + '"' + (histFilter === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
  return '<div class="c"><div class="card-head"><h2>Dernières modifications <span class="count-pill">' + L.length + '</span></h2><div class="card-actions"><input id="hq" class="search-input" type="search" autocomplete="off" placeholder="Rechercher : matricule, nom, détail…" value="' + E(histSearch) + '" oninput="shq(this)">' + filterSel + '<button type="button" onclick="refreshHistory()">Actualiser</button>' + exportBtn('exportHistoryExcel()', !L.length, 'Exporter l’historique en Excel') + '<button type="button" class="s" onclick="clearHistory()"' + (!H.length ? ' disabled' : '') + '>' + (dl === 'h:all' ? 'Confirmer ?' : 'Vider') + '</button></div></div>' +
    (L.length ? '<div class="sc"><table><tr><th>Date & heure</th><th>Action</th><th>Type</th><th>Élément</th><th>Détails</th><th></th></tr>' +
      L.map(x => {
        const linked = x.en === 'Véhicule' && x.rid && vf(x.rid);
        const itemCell = linked ? '<button class="s plate-btn" onclick="openVehicleFiche(\'' + x.rid + '\')">' + E(x.lb) + '</button>' : '<b>' + E(x.lb || '—') + '</b>';
        return '<tr><td style="white-space:nowrap">' + E(fmtDateTime(x.at)) + '</td><td>' + actionBadge(x.ac) + '</td><td><span class="tag">' + E(x.en) + '</span></td><td>' + itemCell + '</td><td>' + (x.dt ? E(x.dt) : '<span class="no">—</span>') + '</td><td><button class="s" onclick="xh(\'' + x.id + '\')">' + (dl === 'h:' + x.id ? 'Confirmer ?' : 'Suppr.') + '</button></td></tr>';
      }).join('') + '</table></div>' : '<div class="m">Aucune modification enregistrée.</div>') + '</div>';
}
function localBackupAvailable() { if (S.v.length || S.r.length || S.f.length || S.d.length) return false; try { const p = JSON.parse(localStorage.getItem('flotte')); return p && Array.isArray(p.v) && Array.isArray(p.r) && Array.isArray(p.f) } catch (e) { return false } }
function backupData() {
  return {
    ...S,
    historique: H.map(x => ({
      id: x.id,
      created_at: x.at,
      action: x.ac,
      entite: x.en,
      enregistrement_id: x.rid || null,
      libelle: x.lb || null,
      details: x.dt || null
    }))
  }
}
function downloadBackupJson() {
  downloadBlob('flotte-sauvegarde-' + todayISO() + '.json', new Blob([JSON.stringify(backupData(), null, 2)], { type: 'application/json' }));
}
function Bk() {
  return '<div class="c"><h2>Sauvegarde</h2><p class="m">Les données sont enregistrées dans PostgreSQL. Vous pouvez exporter un fichier JSON ou importer une ancienne sauvegarde.</p>' +
    '<textarea id="bt" placeholder="Collez ici une sauvegarde à restaurer"></textarea><div style="margin-top:10px"><button onclick="$(\'#bt\').value=JSON.stringify(backupData())">Afficher la sauvegarde</button> <button onclick="downloadBackupJson()">Télécharger JSON</button> <button class="p" onclick="ld()">Restaurer depuis le texte</button> ' + (localBackupAvailable() ? '<button onclick="importBrowserData()">Importer les données de ce navigateur</button>' : '') + '</div><div class="err" id="e"></div></div>'
}
async function importLegacyData(p) {
  if (!p || !Array.isArray(p.v) || !Array.isArray(p.r) || !Array.isArray(p.f) || !Array.isArray(p.d || [])) {
    setStatus('Sauvegarde invalide : les listes v, r, f et d sont requises.');
    return false;
  }
  const payload = { ...p, d: p.d || [], historique: p.historique || [] };
  try {
    await request('/api/data/import', { method: 'POST', body: payload });
  } catch (error) {
    setStatus('Import impossible : ' + (error.message || 'erreur inconnue'));
    R();
    return false;
  }
  tab = 'dash';
  try {
    await loadData();
    dataReady = true;
    setStatus('Import terminé. Les données sont enregistrées dans PostgreSQL.');
  } catch (error) {
    setStatus('Import terminé, mais rechargement impossible : ' + (error.message || 'erreur inconnue'));
  }
  R();
  return true;
}
async function ld() { try { const p = JSON.parse($('#bt').value); if (!Array.isArray(p.v) || !Array.isArray(p.r) || !Array.isArray(p.f)) throw new Error('format invalide'); if (!Array.isArray(p.d)) p.d = []; await importLegacyData(p) } catch (e) { const error = $('#e'); if (error) error.textContent = 'Sauvegarde invalide : ' + (e.message || 'format incorrect') + '.' } }
async function importBrowserData() { try { const value = localStorage.getItem('flotte'); if (!value) throw new Error('aucune sauvegarde locale'); await importLegacyData(JSON.parse(value)) } catch (e) { setStatus('Import navigateur impossible : ' + (e.message || 'sauvegarde invalide')); R() } }
document.addEventListener('click', e => {
  if ((rowMenu || statusFilterOpen || statusMenu) && !e.target.closest('.row-menu,.row-menu-btn,.status-filter-btn,.status-badge-btn')) { closeDashMenus(); R() }
});
document.addEventListener('scroll', () => {
  if (rowMenu || statusFilterOpen || statusMenu) { closeDashMenus(); R() }
}, true);
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('resize', () => {
    if (rowMenu || statusFilterOpen || statusMenu) { closeDashMenus(); R() }
  });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && (rowMenu || statusFilterOpen || statusMenu)) { closeDashMenus(); R(); return }
  const t = e.target; if (e.key !== 'Enter' || !t.matches || !t.matches('input,select') || t.getAttribute('list')) return;
  if (t.id === 'vehFuelPrice') { e.preventDefault(); saveVehicleFuelPrice(); return }
  if (t.dataset && t.dataset.fuelId) { e.preventDefault(); saveFuelRowPrice(t.dataset.fuelId); return }
  const c = t.closest('.c,dialog'); if (!c) return;
  const f = [...c.querySelectorAll('input,select')].filter(x => x.offsetParent !== null && !x.disabled && !x.getAttribute('list'));
  const i = f.indexOf(t); if (i < 0) return;
  e.preventDefault();
  if (i < f.length - 1) { f[i + 1].focus() } else { const b = c.querySelector('button.p'); if (b) { t.blur(); b.click() } }
});
if (themePreference === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', themePreference);
$('#themeSelect').value = themePreference;
start();
