const { pool } = require('./database');

const MAX_AMOUNT_DT = 2000;
const MAX_NUMERIC_12_3 = 999999999.999;

function requestError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function positiveId(value, label) {
  const id = String(value == null ? '' : value);
  if (!/^[1-9]\d*$/.test(id)) throw requestError(400, 'Identifiant ' + label + ' invalide.');
  return id;
}

function decimal(value, label) {
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw requestError(400, 'La valeur de ' + label + ' est invalide.');
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > MAX_NUMERIC_12_3) {
    throw requestError(400, 'La valeur de ' + label + ' doit être un nombre positif valide.');
  }
  const rounded = Number(number.toFixed(3));
  if (Math.abs(number - rounded) > 1e-9) {
    throw requestError(400, 'La valeur de ' + label + ' ne peut pas dépasser 3 décimales.');
  }
  return rounded;
}

function validateUuid(value) {
  if (typeof value !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw requestError(400, 'Identifiant client invalide.');
  }
  return value.toLowerCase();
}

function validateSubmission(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw requestError(400, 'Données invalides.');
  }
  const vehiculeId = positiveId(input.vehiculeId, 'du véhicule');
  const userId = positiveId(input.userId, 'de l’utilisateur');
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  if (!email) throw requestError(400, 'Adresse e-mail du conducteur invalide.');
  const clientUuid = validateUuid(input.clientUuid);
  const montant = decimal(input.montant, 'montant');
  if (montant > MAX_AMOUNT_DT) {
    throw requestError(400, 'Le montant ne peut pas dépasser ' + MAX_AMOUNT_DT + ' DT par saisie.');
  }
  const compteurValue = input.compteur;
  if ((typeof compteurValue !== 'number' && typeof compteurValue !== 'string') ||
      !/^[1-9]\d*$/.test(String(compteurValue)) ||
      Number(compteurValue) > 2147483647) {
    throw requestError(400, 'Le compteur doit être un entier supérieur ou égal à 1.');
  }
  const compteur = Number(compteurValue);
  const note = input.note == null ? null : input.note;
  if (note !== null && (typeof note !== 'string' || note.length > 5000)) {
    throw requestError(400, 'La note doit être un texte de 5000 caractères maximum.');
  }

  return {
    vehiculeId,
    userId,
    email,
    clientUuid,
    montant,
    compteur,
    note
  };
}

async function create(input) {
  const clientUuid = validateUuid(input && input.clientUuid);
  const userId = positiveId(input && input.userId, 'de l’utilisateur');
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [clientUuid]);
    const duplicate = await client.query(
      'SELECT id, vehicule_id, user_id, montant, prix_litre, litres, compteur, saisi_le, client_uuid, note ' +
      'FROM carburant_saisies WHERE client_uuid = $1',
      [clientUuid]
    );
    if (duplicate.rows[0]) {
      if (String(duplicate.rows[0].user_id) !== userId) {
        throw requestError(409, 'Cet identifiant client est déjà associé à une autre saisie.');
      }
      await client.query('COMMIT');
      return { entry: duplicate.rows[0], duplicate: true };
    }

    const submission = validateSubmission(input);
    const vehicleResult = await client.query(
      'SELECT id, matricule, statut, prix_litre FROM vehicules WHERE id = $1 FOR UPDATE',
      [submission.vehiculeId]
    );
    const vehicle = vehicleResult.rows[0];
    if (!vehicle) throw requestError(404, 'Véhicule introuvable.');
    if (vehicle.statut !== 'Actif') {
      throw requestError(409, 'Ce véhicule n’est pas actif et ne peut pas recevoir de saisie carburant.');
    }
    let prixLitre = null;
    let litres = null;
    let addedLitres = 0;
    if (vehicle.prix_litre != null && vehicle.prix_litre !== '') {
      prixLitre = decimal(vehicle.prix_litre, 'prix par litre');
      litres = Number((submission.montant / prixLitre).toFixed(3));
      if (!Number.isFinite(litres) || litres <= 0 || litres > MAX_NUMERIC_12_3) {
        throw requestError(400, 'Le montant et le prix par litre produisent une quantité de litres invalide.');
      }
      addedLitres = litres;
    }

    const lastResult = await client.query(
      'SELECT index_fin FROM carburant ' +
      'WHERE vehicule_id = $1 AND index_fin IS NOT NULL ' +
      'ORDER BY mois DESC NULLS LAST, id DESC LIMIT 1',
      [submission.vehiculeId]
    );
    const lastOdometer = lastResult.rows[0] ? Number(lastResult.rows[0].index_fin) : null;
    if (lastOdometer !== null && submission.compteur < lastOdometer) {
      throw requestError(
        409,
        'Le compteur saisi est inférieur au dernier relevé (' + lastOdometer + '). Contactez un administrateur pour corriger le relevé.'
      );
    }

    const entryResult = await client.query(
      `INSERT INTO carburant_saisies
         (vehicule_id, user_id, montant, prix_litre, litres, compteur, saisi_le, client_uuid, note)
       VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp(), $7, $8)
       RETURNING id, vehicule_id, user_id, montant, prix_litre, litres, compteur, saisi_le, client_uuid, note,
         to_char(saisi_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS event_key`,
      [
        submission.vehiculeId,
        submission.userId,
        submission.montant,
        prixLitre,
        litres,
        submission.compteur,
        submission.clientUuid,
        submission.note
      ]
    );
    const entry = entryResult.rows[0];
    const insertFuel = await client.query(
      'INSERT INTO carburant (vehicule_id, mois, litres, montant, index_debut, index_fin) ' +
      'VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [
        submission.vehiculeId,
        entry.event_key,
        addedLitres,
        submission.montant,
        lastOdometer,
        submission.compteur
      ]
    );
    const fuelRecordId = insertFuel.rows[0].id;
    const label = vehicle.matricule + ' · ' + entry.event_key.slice(0, 7);
    const details = [
      'Montant : ' + submission.montant.toFixed(3) + ' DT',
      'Compteur : ' + submission.compteur,
      'Conducteur : ' + submission.email
    ].join(' · ');
    await client.query(
      'INSERT INTO historique (action, entite, enregistrement_id, libelle, details) ' +
      'VALUES ($1, $2, $3, $4, $5)',
      ['Ajout', 'Carburant', entry.id, label, details]
    );

    await client.query('COMMIT');
    const { event_key: eventKey, ...savedEntry } = entry;
    return {
      entry: savedEntry,
      fuelRecordId,
      duplicate: false
    };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Driver fuel transaction rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { create, validateSubmission, MAX_AMOUNT_DT };
