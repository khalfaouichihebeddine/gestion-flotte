(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const loginPanel = $('#loginPanel');
  const restrictedPanel = $('#restrictedPanel');
  const driverPanel = $('#driverPanel');
  const logoutButton = $('#logoutButton');
  const themeSelect = $('#themeSelect');
  const loginMessage = $('#loginMessage');
  const formMessage = $('#formMessage');
  const entriesMessage = $('#entriesMessage');
  const vehicleSearch = $('#vehicleSearch');
  const vehicleResults = $('#vehicleResults');
  const odometerInput = $('#odometerInput');
  const submitButton = $('#submitButton');
  const LOCAL_DB_NAME = 'gestion-flotte-saisie';
  const THEME_STORAGE_KEY = 'flotte_theme';
  let localDbPromise = null;
  let storageReady = false;
  let currentDriverId = null;
  let lastDriverId = null;
  let offlineAllowed = false;
  let syncingQueue = false;
  let selectedVehicle = null;
  let lastOdometer = null;
  let searchTimer = null;
  let searchRequest = 0;

  const isAdminPanelRole = role => role === 'admin' || role === 'viewer';
  const isStandaloneMode = () => Boolean(
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true
  );

  function applyTheme(preference) {
    const next = ['auto', 'light', 'dark'].includes(preference) ? preference : 'auto';
    if (next === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', next);
    if (themeSelect) themeSelect.value = next;
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch (error) { }
  }

  function initTheme() {
    let saved = 'auto';
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (['auto', 'light', 'dark'].includes(stored)) saved = stored;
    } catch (error) { }
    applyTheme(saved);
  }

  function openLocalDatabase() {
    if (localDbPromise) return localDbPromise;
    localDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('Le stockage local sécurisé n’est pas disponible sur cet appareil.'));
        return;
      }
      const opening = window.indexedDB.open(LOCAL_DB_NAME, 1);
      opening.onupgradeneeded = () => {
        const db = opening.result;
        if (!db.objectStoreNames.contains('pendingEntries')) {
          const entries = db.createObjectStore('pendingEntries', { keyPath: 'clientUuid' });
          entries.createIndex('ownerId', 'ownerId', { unique: false });
        }
        if (!db.objectStoreNames.contains('cachedVehicles')) {
          const vehicles = db.createObjectStore('cachedVehicles', { keyPath: 'cacheKey' });
          vehicles.createIndex('ownerId', 'ownerId', { unique: false });
        }
        if (!db.objectStoreNames.contains('metadata')) db.createObjectStore('metadata', { keyPath: 'key' });
      };
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error || new Error('Impossible d’ouvrir le stockage local.'));
      opening.onblocked = () => reject(new Error('Fermez les autres onglets de saisie puis rechargez cette page.'));
    });
    return localDbPromise;
  }

  function databaseRequest(storeName, mode, action) {
    return openLocalDatabase().then(db => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      let result;
      let request;
      try {
        request = action(transaction.objectStore(storeName));
      } catch (error) {
        reject(error);
        return;
      }
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error || new Error('Erreur de stockage local.'));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error('Erreur de stockage local.'));
      transaction.onabort = () => reject(transaction.error || new Error('Écriture locale annulée.'));
    }));
  }

  const getAllPending = () => databaseRequest('pendingEntries', 'readonly', store => store.getAll());
  const getPendingFor = ownerId => databaseRequest('pendingEntries', 'readonly', store => store.index('ownerId').getAll(String(ownerId)));
  const savePending = entry => databaseRequest('pendingEntries', 'readwrite', store => store.put(entry));
  const removePending = clientUuid => databaseRequest('pendingEntries', 'readwrite', store => store.delete(clientUuid));
  const getCachedVehicles = ownerId => databaseRequest('cachedVehicles', 'readonly', store => store.index('ownerId').getAll(String(ownerId)));
  const getCachedVehicle = (ownerId, vehicleId) => databaseRequest('cachedVehicles', 'readonly', store => store.get(String(ownerId) + ':' + String(vehicleId)));
  const saveMetadata = (key, value) => databaseRequest('metadata', 'readwrite', store => store.put({ key, value }));
  const getMetadata = key => databaseRequest('metadata', 'readonly', store => store.get(key)).then(record => record ? record.value : null);

  async function cacheVehicle(vehicle, ownerId, odometer) {
    const id = String(vehicle.id);
    const existing = await getCachedVehicle(ownerId, id);
    const record = {
      cacheKey: String(ownerId) + ':' + id,
      ownerId: String(ownerId),
      id,
      matricule: vehicle.matricule,
      dernierCompteur: odometer === undefined ? (existing ? existing.dernierCompteur : null) : odometer
    };
    await databaseRequest('cachedVehicles', 'readwrite', store => store.put(record));
    return record;
  }

  function showLogin(message) {
    loginPanel.hidden = false;
    restrictedPanel.hidden = true;
    driverPanel.hidden = true;
    logoutButton.hidden = true;
    loginMessage.textContent = message || '';
    refreshLoginQueueSummary().catch(error => {
      $('#loginQueueMessage').textContent = error.message || 'Impossible de vérifier les saisies en attente.';
    });
  }

  function showRestricted() {
    loginPanel.hidden = true;
    restrictedPanel.hidden = false;
    driverPanel.hidden = true;
    logoutButton.hidden = true;
    refreshRestrictedQueueSummary().catch(error => {
      $('#restrictedQueueMessage').textContent = error.message || 'Impossible de vérifier les saisies en attente.';
    });
  }

  async function showNonDriverSession() {
    currentDriverId = null;
    offlineAllowed = false;
    let storageError = '';
    if (storageReady) {
      try {
        await saveMetadata('offlineAllowed', false);
      } catch (error) {
        storageReady = false;
        storageError = error.message || 'Erreur de stockage local.';
      }
    }
    showRestricted();
    if (storageError) $('#restrictedQueueMessage').textContent = 'Saisies en attente conservées. Statut local non actualisé : ' + storageError;
  }

  function showDriver() {
    loginPanel.hidden = true;
    restrictedPanel.hidden = true;
    driverPanel.hidden = false;
    logoutButton.hidden = false;
    submitButton.disabled = !storageReady;
    if (!storageReady) message(formMessage, 'Le stockage local est indisponible : aucune saisie ne peut être sécurisée hors ligne.', false);
  }

  async function markSessionUnavailable() {
    currentDriverId = null;
    offlineAllowed = false;
    if (storageReady) {
      try {
        await saveMetadata('offlineAllowed', false);
      } catch (error) {
        storageReady = false;
        if (!navigator.onLine || isStandaloneMode()) {
          showLogin('Veuillez vous reconnecter. Le stockage local est indisponible : ' + (error.message || 'erreur de stockage.'));
          return;
        }
      }
    }
    if (navigator.onLine && !isStandaloneMode()) {
      window.location.assign('/');
      return;
    }
    showLogin('Veuillez vous reconnecter.');
  }

  async function request(url, options) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options && options.headers ? options.headers : {}) }
    });
    let result = null;
    if (response.status !== 204) {
      try {
        result = await response.json();
      } catch (error) {
        throw new Error('Réponse illisible du serveur.');
      }
    }
    if (!response.ok) {
      const requestError = new Error(result && result.error ? result.error : 'La requête a échoué.');
      requestError.status = response.status;
      if (response.status === 401 && url !== '/api/auth/login') await markSessionUnavailable();
      if (response.status === 403 && url.startsWith('/api/driver/')) await showNonDriverSession();
      throw requestError;
    }
    return result;
  }

  function message(element, text, success) {
    element.textContent = text || '';
    element.classList.toggle('success', Boolean(success));
  }

  function makeClientUuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    if (!window.crypto || !window.crypto.getRandomValues) throw new Error('Identifiant sécurisé indisponible sur cet appareil.');
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function clearVehicleResults() {
    vehicleResults.replaceChildren();
    vehicleSearch.setAttribute('aria-expanded', 'false');
  }

  function renderVehicleOptions(vehicles, messageText) {
    clearVehicleResults();
    if (!vehicles.length) {
      $('#vehicleMessage').textContent = messageText;
      return;
    }
    $('#vehicleMessage').textContent = messageText;
    vehicles.forEach(vehicle => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'vehicle-option';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = vehicle.matricule;
      option.addEventListener('click', () => selectVehicle(vehicle));
      vehicleResults.appendChild(option);
    });
    vehicleSearch.setAttribute('aria-expanded', 'true');
  }

  async function cachedVehicleMatches(query) {
    if (!storageReady || !currentDriverId) return [];
    const term = query.toLocaleLowerCase();
    return (await getCachedVehicles(currentDriverId))
      .filter(vehicle => vehicle.matricule.toLocaleLowerCase().includes(term))
      .sort((left, right) => left.matricule.localeCompare(right.matricule))
      .slice(0, 20);
  }

  async function searchVehicles(query) {
    const requestId = ++searchRequest;
    if (!currentDriverId) return;
    if (!navigator.onLine) {
      try {
        const cached = await cachedVehicleMatches(query);
        if (requestId === searchRequest) {
          renderVehicleOptions(cached, cached.length
            ? 'Hors ligne : véhicules enregistrés sur cet appareil.'
            : 'Aucun véhicule enregistré pour une recherche hors ligne.');
        }
      } catch (error) {
        $('#vehicleMessage').textContent = error.message || 'Impossible de lire les véhicules enregistrés.';
      }
      return;
    }
    try {
      const vehicles = await request('/api/driver/vehicles?q=' + encodeURIComponent(query));
      if (requestId !== searchRequest) return;
      if (storageReady) await Promise.all(vehicles.map(vehicle => cacheVehicle(vehicle, currentDriverId)));
      renderVehicleOptions(vehicles, vehicles.length
        ? 'Touchez un véhicule pour le sélectionner.'
        : (query ? 'Aucun véhicule actif trouvé.' : 'Aucun véhicule actif associé à votre compte.'));
    } catch (error) {
      if (error.status === 401 || error.status === 403) return;
      let cached;
      try {
        cached = await cachedVehicleMatches(query);
      } catch (storageError) {
        $('#vehicleMessage').textContent = storageError.message || 'Impossible de lire les véhicules enregistrés.';
        return;
      }
      if (requestId !== searchRequest) return;
      renderVehicleOptions(cached, cached.length
        ? 'Serveur indisponible : véhicules enregistrés sur cet appareil.'
        : (error.message || 'Recherche impossible.'));
    }
  }

  async function setOdometerMinimum(vehicle, serverOdometer) {
    let known = serverOdometer;
    if (known === undefined && storageReady) {
      const cached = await getCachedVehicle(currentDriverId, vehicle.id);
      known = cached ? cached.dernierCompteur : null;
    }
    const pending = storageReady ? await getPendingFor(currentDriverId) : [];
    const pendingForVehicle = pending.filter(entry => String(entry.payload.vehiculeId) === String(vehicle.id));
    const pendingMaximum = pendingForVehicle.reduce((maximum, entry) => Math.max(maximum, Number(entry.payload.compteur)), 0);
    const values = [known === null || known === undefined ? 0 : Number(known), pendingMaximum].filter(value => value > 0);
    lastOdometer = values.length ? Math.max(...values) : null;
    odometerInput.min = String(lastOdometer || 1);
    if (lastOdometer === null) {
      $('#odometerMessage').textContent = 'Aucun relevé précédent. Saisissez le compteur actuel.';
    } else {
      const pendingText = pendingForVehicle.length ? ' Inclut une saisie enregistrée en attente.' : '';
      $('#odometerMessage').textContent = 'Dernier relevé connu : ' + lastOdometer.toLocaleString('fr-FR') + ' km. Le compteur ne peut pas être inférieur.' + pendingText;
    }
  }

  async function selectVehicle(vehicle) {
    searchRequest++;
    selectedVehicle = vehicle;
    lastOdometer = null;
    vehicleSearch.value = vehicle.matricule;
    clearVehicleResults();
    $('#vehicleMessage').textContent = 'Véhicule sélectionné : ' + vehicle.matricule;
    $('#odometerMessage').textContent = 'Chargement du dernier relevé…';
    odometerInput.removeAttribute('min');
    if (!navigator.onLine) {
      try {
        await setOdometerMinimum(vehicle);
      } catch (error) {
        $('#odometerMessage').textContent = error.message || 'Impossible de lire le dernier relevé enregistré.';
      }
      return;
    }
    try {
      const result = await request('/api/driver/vehicles/' + encodeURIComponent(vehicle.id) + '/odometer');
      if (storageReady) await cacheVehicle(vehicle, currentDriverId, result.dernierCompteur);
      await setOdometerMinimum(vehicle, result.dernierCompteur);
    } catch (error) {
      if (error.status === 401 || error.status === 403 || (error.status && error.status < 500)) {
        if (error.status !== 401) $('#odometerMessage').textContent = error.message || 'Lecture du compteur impossible.';
        return;
      }
      try {
        await setOdometerMinimum(vehicle);
        $('#odometerMessage').textContent += ' Serveur indisponible : valeur enregistrée sur cet appareil.';
      } catch (storageError) {
        $('#odometerMessage').textContent = storageError.message || 'Lecture du compteur impossible.';
      }
    }
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Date inconnue' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
  }

  async function refreshLoginQueueSummary() {
    const element = $('#loginQueueMessage');
    if (!storageReady) {
      element.textContent = '';
      return;
    }
    const pending = await getAllPending();
    if (!pending.length) {
      element.textContent = '';
      return;
    }
    const ownCount = lastDriverId ? pending.filter(entry => entry.ownerId === String(lastDriverId)).length : 0;
    const otherCount = pending.length - ownCount;
    element.textContent = ownCount
      ? ownCount + ' saisie(s) en attente. Connectez-vous avec le compte conducteur concerné pour les envoyer.' +
        (otherCount ? ' D’autres saisies sont liées à un autre compte sur cet appareil.' : '')
      : 'Des saisies en attente sont conservées sur cet appareil pour un autre compte conducteur.';
  }

  async function refreshRestrictedQueueSummary() {
    const pending = storageReady ? await getAllPending() : [];
    $('#restrictedQueueMessage').textContent = pending.length
      ? 'Les saisies en attente restent conservées sur cet appareil (' + pending.length + ').'
      : '';
  }

  async function renderQueueNotice(pending) {
    const allPending = storageReady ? await getAllPending() : [];
    const otherCount = allPending.length - pending.length;
    let text = pending.length
      ? pending.length + ' saisie(s) en attente de synchronisation.'
      : '';
    if (!navigator.onLine && pending.length) text += ' Vous êtes hors ligne; elles restent sur cet appareil.';
    if (otherCount > 0) text += (text ? ' ' : '') + otherCount + ' saisie(s) en attente pour un autre compte.';
    message($('#queueNotice'), text, false);
  }

  function renderEntries(entries, pendingEntries) {
    const list = $('#entryList');
    list.replaceChildren();
    const combined = [
      ...entries.map(entry => ({ ...entry, pending: false, displayDate: entry.saisi_le })),
      ...pendingEntries.map(entry => ({
        matricule: entry.matricule,
        montant: entry.payload.montant,
        compteur: entry.payload.compteur,
        clientUuid: entry.clientUuid,
        pending: true,
        displayDate: entry.createdAt,
        lastError: entry.lastError
      }))
    ].sort((left, right) => new Date(right.displayDate).getTime() - new Date(left.displayDate).getTime()).slice(0, 10);
    if (!combined.length) {
      message(entriesMessage, 'Aucune saisie récente.', false);
      return;
    }
    message(entriesMessage, '', false);
    combined.forEach(entry => {
      const item = document.createElement('li');
      item.className = 'entry-item';
      const main = document.createElement('div');
      main.className = 'entry-main';
      const matricule = document.createElement('span');
      matricule.textContent = entry.matricule;
      const status = document.createElement('span');
      status.className = 'entry-status' + (entry.pending ? ' pending' : '');
      status.textContent = entry.pending ? (entry.lastError ? 'À vérifier' : 'En attente') : 'Envoyée';
      main.append(matricule, status);
      const details = document.createElement('div');
      details.className = 'entry-detail';
      [
        Number(entry.montant).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }) + ' DT',
        Number(entry.compteur).toLocaleString('fr-FR') + ' km',
        formatDate(entry.displayDate)
      ].forEach(text => {
        const detail = document.createElement('span');
        detail.textContent = text;
        details.appendChild(detail);
      });
      item.append(main, details);
      if (entry.pending && entry.lastError) {
        const errorText = document.createElement('p');
        errorText.className = 'hint';
        errorText.textContent = entry.lastError;
        item.appendChild(errorText);
      }
      if (entry.pending) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'entry-retry';
        retry.textContent = entry.lastError ? 'Réessayer' : 'Envoyer maintenant';
        retry.addEventListener('click', async () => {
          const sent = await syncPending(entry.clientUuid, true);
          if (sent.includes(entry.clientUuid)) message(formMessage, 'Saisie en attente envoyée avec succès.', true);
          await loadEntries();
        });
        item.appendChild(retry);
      }
      list.appendChild(item);
    });
  }

  async function syncPending(forceUuid) {
    if (!storageReady || !currentDriverId || !navigator.onLine || syncingQueue) return [];
    syncingQueue = true;
    const sentIds = [];
    try {
      const ownerId = String(currentDriverId);
      const pending = (await getPendingFor(ownerId)).sort((left, right) =>
        new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime());
      for (const entry of pending) {
        if (entry.lastError && entry.clientUuid !== forceUuid && forceUuid !== true) continue;
        try {
          await request('/api/driver/fuel', {
            method: 'POST',
            body: JSON.stringify(entry.payload)
          });
          await removePending(entry.clientUuid);
          sentIds.push(entry.clientUuid);
        } catch (error) {
          if (error.status === 401) return sentIds;
          if (error.status === 403) return sentIds;
          if (error.status && error.status < 500 && error.status !== 429) {
            entry.lastError = error.message || 'Le serveur a refusé cette saisie.';
            await savePending(entry);
            continue;
          }
          break;
        }
      }
    } catch (error) {
      storageReady = false;
      submitButton.disabled = true;
      message(formMessage, 'Impossible de lire ou mettre à jour les saisies locales : ' + (error.message || 'erreur de stockage.'), false);
    } finally {
      syncingQueue = false;
    }
    return sentIds;
  }

  async function loadEntries() {
    const ownerId = currentDriverId;
    let sentEntries = [];
    let loadError = '';
    try {
      if (ownerId && navigator.onLine) sentEntries = await request('/api/driver/fuel');
    } catch (error) {
      if (error.status !== 401 && error.status !== 403) loadError = error.message || 'Chargement des saisies impossible.';
    }
    try {
      const pending = ownerId && storageReady ? await getPendingFor(ownerId) : [];
      renderEntries(sentEntries, pending);
      await renderQueueNotice(pending);
      if (loadError && !sentEntries.length && !pending.length) message(entriesMessage, loadError, false);
    } catch (error) {
      storageReady = false;
      submitButton.disabled = true;
      message(entriesMessage, 'Impossible de lire les saisies locales : ' + (error.message || 'erreur de stockage.'), false);
    }
  }

  async function refreshDriverView() {
    await Promise.all([loadEntries(), searchVehicles('')]);
    const sent = await syncPending(true);
    if (sent.length) {
      message(formMessage, sent.length === 1
        ? 'Saisie en attente envoyée avec succès.'
        : 'Saisies en attente envoyées avec succès.', true);
      await loadEntries();
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    const loginForm = event.currentTarget;
    message(loginMessage, '', false);
    const form = new FormData(loginForm);
    try {
      const session = await request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email').trim(), password: form.get('password') })
      });
      if (isAdminPanelRole(session.role)) {
        window.location.assign('/');
        return;
      }
      if (session.role !== 'driver') {
        await showNonDriverSession();
        return;
      }
      if (!session.userId) throw new Error('La session conducteur ne contient pas d’identifiant.');
      try {
        await persistDriverContext(session.userId);
      } catch (storageError) {
        storageReady = false;
        currentDriverId = String(session.userId);
        message(formMessage, 'Session ouverte, mais le stockage local est indisponible : les saisies sont désactivées.', false);
      }
      showDriver();
      loginForm.reset();
      await refreshDriverView();
    } catch (error) {
      if (error.status !== 401) message(loginMessage, error.message || 'Connexion impossible.', false);
      else message(loginMessage, error.message || 'Adresse e-mail ou mot de passe incorrect.', false);
    }
  }

  async function submitFuelEntry(event) {
    event.preventDefault();
    message(formMessage, '', false);
    if (!storageReady || !currentDriverId) {
      message(formMessage, 'Connectez-vous et vérifiez que le stockage local est disponible avant de saisir un plein.', false);
      return;
    }
    if (!selectedVehicle) {
      message(formMessage, 'Choisissez un véhicule actif.', false);
      return;
    }
    const montant = Number($('#amountInput').value);
    const compteur = Number(odometerInput.value);
    if (!Number.isFinite(montant) || montant <= 0 || montant > 2000) {
      message(formMessage, 'Le montant doit être supérieur à 0 DT et ne pas dépasser 2 000 DT.', false);
      return;
    }
    if (!Number.isInteger(compteur) || compteur < 1) {
      message(formMessage, 'Le compteur doit être un nombre entier supérieur ou égal à 1.', false);
      return;
    }
    let queuedForVehicle;
    try {
      queuedForVehicle = (await getPendingFor(currentDriverId))
        .filter(entry => String(entry.payload.vehiculeId) === String(selectedVehicle.id));
    } catch (error) {
      storageReady = false;
      submitButton.disabled = true;
      message(formMessage, 'Impossible de vérifier les saisies en attente : ' + (error.message || 'erreur de stockage.'), false);
      return;
    }
    const queuedMaximum = queuedForVehicle.reduce((maximum, entry) => Math.max(maximum, Number(entry.payload.compteur)), 0);
    const minimumOdometer = Math.max(lastOdometer || 0, queuedMaximum);
    if (minimumOdometer && compteur < minimumOdometer) {
      message(formMessage, 'Le compteur ne peut pas être inférieur au dernier relevé connu.', false);
      return;
    }

    let clientUuid;
    try {
      clientUuid = makeClientUuid();
    } catch (error) {
      message(formMessage, error.message, false);
      return;
    }
    const payload = {
      vehiculeId: selectedVehicle.id,
      montant,
      compteur,
      clientUuid,
      note: $('#noteInput').value.trim() || null
    };
    const queueEntry = {
      clientUuid,
      ownerId: String(currentDriverId),
      payload,
      matricule: selectedVehicle.matricule,
      createdAt: new Date().toISOString(),
      lastError: null
    };
    submitButton.disabled = true;
    try {
      await savePending(queueEntry);
      $('#amountInput').value = '';
      $('#noteInput').value = '';
      odometerInput.value = '';
      message(formMessage, 'Saisie enregistrée sur cet appareil. Envoi en cours…', true);
      const sent = await syncPending(clientUuid);
      if (sent.includes(clientUuid)) {
        message(formMessage, 'Plein enregistré avec succès.', true);
      } else {
        const failed = storageReady ? (await getPendingFor(currentDriverId)).find(entry => entry.clientUuid === clientUuid) : null;
        message(formMessage, failed && failed.lastError
          ? failed.lastError
          : 'Saisie conservée en attente. Elle sera envoyée dès que la connexion sera rétablie.', false);
      }
      await loadEntries();
      if (currentDriverId && navigator.onLine && selectedVehicle) await selectVehicle(selectedVehicle);
    } catch (error) {
      message(formMessage, 'Impossible de conserver la saisie sur cet appareil : ' + (error.message || 'erreur de stockage.'), false);
    } finally {
      submitButton.disabled = !storageReady;
    }
  }

  async function logout() {
    try {
      const pending = storageReady ? await getAllPending() : [];
      if (pending.length && !window.confirm(
        'Des saisies sont encore en attente. Elles resteront conservées sur cet appareil et ne seront envoyées qu’après connexion au compte conducteur concerné. Voulez-vous vous déconnecter ?'
      )) return;
      await request('/api/auth/logout', { method: 'POST' });
      selectedVehicle = null;
      currentDriverId = null;
      offlineAllowed = false;
      if (storageReady) {
        try {
          await saveMetadata('offlineAllowed', false);
        } catch (error) {
          if (!navigator.onLine || isStandaloneMode()) {
            showLogin('Déconnexion effectuée, mais le statut local n’a pas pu être actualisé.');
            return;
          }
        }
      }
      if (navigator.onLine && !isStandaloneMode()) {
        window.location.assign('/');
        return;
      }
      showLogin('Vous êtes déconnecté.');
    } catch (error) {
      if (error.status !== 401) message(driverPanel.hidden ? loginMessage : formMessage, error.message || 'Déconnexion impossible.', false);
    }
  }

  async function registerServiceWorker() {
    const installNote = $('#installNote');
    if (window.location.protocol !== 'https:') {
      installNote.textContent = 'Pour installer l’application et utiliser son interface hors ligne, ouvrez-la en HTTPS.';
      installNote.hidden = false;
      return;
    }
    if (!('serviceWorker' in navigator)) {
      installNote.textContent = 'Ce navigateur ne prend pas en charge l’installation hors ligne.';
      installNote.hidden = false;
      return;
    }
    try {
      await navigator.serviceWorker.register('/saisie/service-worker.js', { scope: '/saisie/' });
    } catch (error) {
      installNote.textContent = 'Installation hors ligne indisponible : ' + (error.message || 'enregistrement impossible.');
      installNote.hidden = false;
    }
  }

  async function persistDriverContext(driverId) {
    currentDriverId = String(driverId);
    lastDriverId = currentDriverId;
    offlineAllowed = true;
    if (!storageReady) return;
    try {
      await saveMetadata('lastDriverId', lastDriverId);
      await saveMetadata('offlineAllowed', true);
    } catch (error) {
      storageReady = false;
      throw error;
    }
  }

  async function checkSession() {
    if (storageReady) {
      lastDriverId = await getMetadata('lastDriverId');
      offlineAllowed = (await getMetadata('offlineAllowed')) === true;
    }
    await registerServiceWorker();
    try {
      const session = await request('/api/auth/me');
      if (!session.authenticated) {
        await markSessionUnavailable();
        return;
      }
      if (isAdminPanelRole(session.role)) {
        window.location.assign('/');
        return;
      }
      if (session.role !== 'driver') {
        await showNonDriverSession();
        return;
      }
      if (!session.userId) {
        await markSessionUnavailable();
        return;
      }
      await persistDriverContext(session.userId);
      showDriver();
      await refreshDriverView();
    } catch (error) {
      if (error.status === 401) return;
      if (storageReady && offlineAllowed && lastDriverId) {
        currentDriverId = String(lastDriverId);
        showDriver();
        message($('#queueNotice'), 'Serveur indisponible. Les saisies seront conservées sur cet appareil.', false);
        await refreshDriverView();
        return;
      }
      showLogin(error.message || 'Impossible de vérifier la session.');
    }
  }

  async function handleConnectionRestored() {
    try {
      const session = await request('/api/auth/me');
      if (!session.authenticated) {
        await markSessionUnavailable();
        return;
      }
      if (isAdminPanelRole(session.role)) {
        window.location.assign('/');
        return;
      }
      if (session.role !== 'driver' || !session.userId) {
        await showNonDriverSession();
        return;
      }
      await persistDriverContext(session.userId);
      showDriver();
      await refreshDriverView();
    } catch (error) {
      if (error.status !== 401 && currentDriverId) {
        await searchVehicles(vehicleSearch.value.trim());
        await syncPending();
        await loadEntries();
      }
    }
  }

  $('#loginForm').addEventListener('submit', handleLogin);
  $('#fuelForm').addEventListener('submit', submitFuelEntry);
  $('#refreshEntriesButton').addEventListener('click', loadEntries);
  logoutButton.addEventListener('click', logout);
  $('#restrictedLogoutButton').addEventListener('click', logout);
  if (themeSelect) themeSelect.addEventListener('change', event => applyTheme(event.target.value));
  initTheme();
  vehicleSearch.addEventListener('input', () => {
    searchRequest++;
    selectedVehicle = null;
    lastOdometer = null;
    odometerInput.value = '';
    $('#odometerMessage').textContent = 'Sélectionnez un véhicule pour afficher le dernier relevé connu.';
    clearTimeout(searchTimer);
    const query = vehicleSearch.value.trim();
    searchTimer = setTimeout(() => searchVehicles(query), 250);
  });
  window.addEventListener('online', handleConnectionRestored);
  window.addEventListener('offline', () => {
    if (currentDriverId) {
      loadEntries().catch(error => message(entriesMessage, error.message || 'Actualisation impossible.', false));
      message($('#queueNotice'), 'Hors ligne : les nouvelles saisies resteront sur cet appareil.', false);
    }
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data && event.data.type === 'SYNC_REQUESTED') handleConnectionRestored();
    });
  }
  openLocalDatabase().then(() => {
    storageReady = true;
    return checkSession();
  }).catch(error => {
    storageReady = false;
    $('#installNote').textContent = error.message || 'Le stockage local est indisponible.';
    $('#installNote').hidden = false;
    return checkSession();
  }).catch(error => {
    showLogin(error.message || 'Impossible de préparer l’interface conducteur.');
  });
})();
