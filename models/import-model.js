const { pool } = require('./database');
const { badRequest, validateRow } = require('../validation/data-validation');

const validStatuts = ['Actif', 'Non actif', 'En panne'];
const entityTables = {
  Véhicule: 'vehicules',
  Chauffeur: 'chauffeurs',
  Réparation: 'reparations',
  Carburant: 'carburant'
};

function asText(value) {
  return value == null ? '' : String(value);
}

function nullableText(value) {
  const text = asText(value).trim();
  return text || null;
}

function nullableNumber(value, field) {
  if (value == null || String(value).trim() === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) throw badRequest('Valeur numérique invalide pour ' + field + '.');
  return number;
}

function importArrays(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      !Array.isArray(payload.v) || !Array.isArray(payload.r) || !Array.isArray(payload.f)) {
    throw badRequest('Sauvegarde invalide : les listes v, r et f sont requises.');
  }
  const drivers = payload.d == null ? [] : payload.d;
  const history = payload.historique == null ? [] : payload.historique;
  if (!Array.isArray(drivers) || !Array.isArray(history)) {
    throw badRequest('Sauvegarde invalide : les listes d et historique doivent être des tableaux.');
  }
  if ([...payload.v, ...payload.r, ...payload.f, ...drivers, ...history].some(
    item => !item || typeof item !== 'object' || Array.isArray(item)
  )) {
    throw badRequest('Sauvegarde invalide : une entrée est incorrecte.');
  }
  for (const vehicle of payload.v) {
    if (!asText(vehicle.m).trim()) {
      throw badRequest('Import interrompu : un véhicule ne possède pas de matricule.');
    }
  }
  return { drivers, vehicles: payload.v, repairs: payload.r, fuel: payload.f, history };
}

function repairKey(row) {
  const amount = row.m === '' || row.m == null ? '' : Number(row.m);
  return JSON.stringify([
    String(row.v || ''),
    row.d || '',
    row.p || '',
    row.n || '',
    amount,
    row.o || ''
  ]);
}

function vehicleRow(source, chauffeurId) {
  const statut = source.st === 'Panne'
    ? 'En panne'
    : validStatuts.includes(source.st) ? source.st : 'Actif';
  const row = {
    matricule: asText(source.m).trim(),
    type: nullableText(source.t),
    filiale: nullableText(source.b),
    chauffeur_id: chauffeurId,
    statut,
    visite_fin: nullableText(source.vt),
    visite_debut: nullableText(source.vt0),
    assurance_fin: nullableText(source.as),
    assurance_debut: nullableText(source.as0),
    taxe_fin: nullableText(source.tx),
    taxe_debut: nullableText(source.tx0),
    carte_fin: nullableText(source.ci),
    carte_debut: nullableText(source.ci0),
    prix_litre: nullableNumber(source.pl, 'prix par litre')
  };
  validateRow('vehicules', row);
  return row;
}

function historyValues(source, idMaps) {
  const action = nullableText(source.action || source.ac);
  const entity = nullableText(source.entite || source.en);
  if (!action || !entity) throw badRequest('Sauvegarde invalide : une entrée historique est incomplète.');

  const sourceId = source.enregistrement_id == null ? source.rid : source.enregistrement_id;
  let recordId = sourceId == null || sourceId === '' ? null : String(sourceId);
  if (recordId !== null && !/^\d+$/.test(recordId)) {
    throw badRequest('Sauvegarde invalide : identifiant historique incorrect.');
  }
  const table = entityTables[entity];
  if (recordId !== null && table && idMaps[table].has(recordId)) {
    recordId = idMaps[table].get(recordId);
  }

  return [
    source.created_at || source.at || null,
    action,
    entity,
    recordId,
    nullableText(source.libelle == null ? source.lb : source.libelle),
    nullableText(source.details == null ? source.dt : source.details)
  ];
}

async function importBackup(payload) {
  const arrays = importArrays(payload);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const [driverResult, vehicleResult, repairResult] = await Promise.all([
      client.query('SELECT id, nom FROM chauffeurs'),
      client.query('SELECT id, matricule FROM vehicules'),
      client.query('SELECT id, vehicule_id, date_reparation, pieces, num_piece, montant, observation FROM reparations')
    ]);

    const driverByName = new Map(driverResult.rows.map(row => [asText(row.nom).trim().toLowerCase(), String(row.id)]));
    const vehicleByMatricule = new Map(vehicleResult.rows.map(row => [asText(row.matricule).trim().toLowerCase(), String(row.id)]));
    const currentVehicleIds = new Set(vehicleResult.rows.map(row => String(row.id)));
    const sourceVehicleIds = new Set(arrays.vehicles.filter(row => row.id != null).map(row => String(row.id)));
    for (const item of [...arrays.repairs, ...arrays.fuel]) {
      if (item.v != null && !sourceVehicleIds.has(String(item.v)) && !currentVehicleIds.has(String(item.v))) {
        throw badRequest('Import impossible : une réparation ou consommation référence un véhicule absent de la sauvegarde.');
      }
    }

    const driverIds = new Map();
    const vehicleIds = new Map();
    const repairIds = new Map();
    const fuelIds = new Map();
    const sourceDrivers = [
      ...arrays.drivers,
      ...arrays.vehicles.map(vehicle => vehicle.c ? { n: vehicle.c, p: '' } : null).filter(Boolean)
    ];

    for (const source of sourceDrivers) {
      const name = asText(source.n).trim();
      if (!name) continue;
      const key = name.toLowerCase();
      let id = driverByName.get(key);
      if (!id) {
        const row = {
          nom: name,
          telephone: nullableText(source.p),
          email: nullableText(source.email)
        };
        validateRow('chauffeurs', row);
        const result = await client.query(
          'INSERT INTO chauffeurs (nom, telephone, email) VALUES ($1, $2, $3) RETURNING id, nom',
          [row.nom, row.telephone, row.email]
        );
        id = String(result.rows[0].id);
        driverByName.set(key, id);
      }
      if (source.id != null) driverIds.set(String(source.id), id);
    }

    for (const source of arrays.vehicles) {
      const key = asText(source.m).trim().toLowerCase();
      let id = vehicleByMatricule.get(key);
      if (!id) {
        const chauffeurId = driverByName.get(asText(source.c).trim().toLowerCase()) || null;
        const row = vehicleRow(source, chauffeurId);
        const columns = Object.keys(row);
        const values = Object.values(row);
        const placeholders = values.map((value, index) => '$' + (index + 1)).join(', ');
        const result = await client.query(
          'INSERT INTO vehicules (' + columns.join(', ') + ') VALUES (' + placeholders + ') RETURNING id',
          values
        );
        id = String(result.rows[0].id);
        vehicleByMatricule.set(key, id);
      } else if (Object.prototype.hasOwnProperty.call(source, 'pl')) {
        const price = nullableNumber(source.pl, 'prix par litre');
        validateRow('vehicules', { prix_litre: price });
        await client.query('UPDATE vehicules SET prix_litre = $1 WHERE id = $2', [price, id]);
      }
      if (source.id != null) vehicleIds.set(String(source.id), id);
    }

    const knownRepairs = new Map(repairResult.rows.map(row => {
      const mapped = {
        v: String(row.vehicule_id),
        d: row.date_reparation || '',
        p: row.pieces || '',
        n: row.num_piece || '',
        m: row.montant,
        o: row.observation || ''
      };
      return [repairKey(mapped), String(row.id)];
    }));

    for (const source of arrays.repairs) {
      const vehicleId = vehicleIds.get(String(source.v)) || String(source.v || '');
      if (!vehicleIds.has(String(source.v)) && !currentVehicleIds.has(vehicleId)) {
        throw badRequest('Import interrompu : véhicule introuvable pour une réparation.');
      }
      const key = repairKey({
        v: vehicleId,
        d: source.d,
        p: source.p,
        n: source.n,
        m: source.m,
        o: source.o
      });
      let id = knownRepairs.get(key);
      if (!id) {
        const row = {
          vehicule_id: vehicleId,
          date_reparation: nullableText(source.d),
          pieces: nullableText(source.p),
          num_piece: nullableText(source.n),
          montant: nullableNumber(source.m, 'montant'),
          observation: nullableText(source.o)
        };
        validateRow('reparations', row);
        const result = await client.query(
          'INSERT INTO reparations (vehicule_id, date_reparation, pieces, num_piece, montant, observation) ' +
          'VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
          Object.values(row)
        );
        id = String(result.rows[0].id);
        knownRepairs.set(key, id);
      }
      if (source.id != null) repairIds.set(String(source.id), id);
    }

    for (const source of arrays.fuel) {
      const vehicleId = vehicleIds.get(String(source.v)) || String(source.v || '');
      if (!vehicleIds.has(String(source.v)) && !currentVehicleIds.has(vehicleId)) {
        throw badRequest('Import interrompu : véhicule introuvable pour une consommation.');
      }
      const values = [
        vehicleId,
        nullableText(source.mo),
        nullableNumber(source.l, 'litres'),
        nullableNumber(source.a, 'montant'),
        nullableNumber(source.i0, 'index_debut'),
        nullableNumber(source.i1, 'index_fin')
      ];
      validateRow('carburant', {
        vehicule_id: values[0],
        mois: values[1],
        litres: values[2],
        montant: values[3],
        index_debut: values[4],
        index_fin: values[5]
      });
      const result = await client.query(
        'INSERT INTO carburant (vehicule_id, mois, litres, montant, index_debut, index_fin) ' +
        'VALUES ($1, $2, $3, $4, $5, $6) ' +
        'ON CONFLICT (vehicule_id, mois) DO UPDATE SET litres = EXCLUDED.litres, ' +
        'montant = EXCLUDED.montant, index_debut = EXCLUDED.index_debut, index_fin = EXCLUDED.index_fin ' +
        'RETURNING id',
        values
      );
      if (source.id != null) fuelIds.set(String(source.id), String(result.rows[0].id));
    }

    const idMaps = {
      chauffeurs: driverIds,
      vehicules: vehicleIds,
      reparations: repairIds,
      carburant: fuelIds
    };
    for (const source of arrays.history) {
      const values = historyValues(source, idMaps);
      await client.query(
        `INSERT INTO historique (created_at, action, entite, enregistrement_id, libelle, details)
         SELECT COALESCE($1::timestamptz, NOW()), $2, $3, $4::bigint, $5, $6
         WHERE NOT EXISTS (
           SELECT 1 FROM historique
           WHERE created_at = COALESCE($1::timestamptz, NOW())
             AND action = $2
             AND entite = $3
             AND enregistrement_id IS NOT DISTINCT FROM $4::bigint
             AND libelle IS NOT DISTINCT FROM $5::text
             AND details IS NOT DISTINCT FROM $6::text
         )`,
        values
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Import rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { importBackup };
