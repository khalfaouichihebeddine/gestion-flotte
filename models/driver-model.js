const { pool } = require('./database');

async function searchActiveVehicles(matricule, userId) {
  const search = typeof matricule === 'string' ? matricule.trim() : '';
  if (!search) {
    const assigned = await pool.query(
      `SELECT vehicules.id, vehicules.matricule
       FROM users
       JOIN chauffeurs ON chauffeurs.id = users.chauffeur_id
       JOIN vehicules ON vehicules.chauffeur_id = chauffeurs.id
       WHERE users.id = $1 AND vehicules.statut = 'Actif'
       ORDER BY vehicules.matricule
       LIMIT 1`,
      [userId]
    );
    return assigned.rows;
  }

  const result = await pool.query(
    `SELECT id, matricule
     FROM vehicules
     WHERE statut = 'Actif'
       AND POSITION(LOWER($1) IN LOWER(matricule)) > 0
     ORDER BY matricule
     LIMIT 20`,
    [search]
  );
  return result.rows;
}

async function getActiveVehicleOdometer(vehicleId) {
  const result = await pool.query(
    `SELECT v.id, v.matricule, latest.index_fin AS dernier_compteur
     FROM vehicules v
     LEFT JOIN LATERAL (
       SELECT index_fin
       FROM carburant
       WHERE vehicule_id = v.id AND index_fin IS NOT NULL
       ORDER BY mois DESC NULLS LAST, id DESC
       LIMIT 1
     ) latest ON TRUE
     WHERE v.id = $1 AND v.statut = 'Actif'`,
    [vehicleId]
  );
  return result.rows[0] || null;
}

async function listOwnFuelEntries(userId) {
  const result = await pool.query(
    `SELECT saisies.id, saisies.vehicule_id, vehicules.matricule,
            saisies.montant, saisies.prix_litre, saisies.litres,
            saisies.compteur, saisies.saisi_le, saisies.note
     FROM carburant_saisies saisies
     JOIN vehicules ON vehicules.id = saisies.vehicule_id
     WHERE saisies.user_id = $1
     ORDER BY saisies.saisi_le DESC, saisies.id DESC
     LIMIT 10`,
    [userId]
  );
  return result.rows;
}

module.exports = { searchActiveVehicles, getActiveVehicleOdometer, listOwnFuelEntries };
