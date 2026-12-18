const { pool } = require('./database');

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
  prix_litre: 'Prix/L',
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
    const vehicle = await pool.query('SELECT matricule FROM vehicules WHERE id = $1', [row.vehicule_id]);
    plate = vehicle.rows[0] ? vehicle.rows[0].matricule : '';
  }
  if (table === 'reparations') return [plate, row.pieces].filter(Boolean).join(' · ');
  if (table === 'carburant') return [plate, row.mois].filter(Boolean).join(' · ');
  return plate;
}

function summarizeDetails(table, action, row, body) {
  if (action === 'Modification' && body) {
    const keys = Object.keys(body).filter(key => key !== 'vehicule_id' && !key.endsWith('_debut'));
    const shown = keys.length ? keys : Object.keys(body);
    if (shown.length <= 2) {
      return shown.map(key =>
        (fieldLabels[key] || key) + ' : ' + (body[key] == null || body[key] === '' ? '—' : body[key])
      ).join(' · ');
    }
    return shown.map(key => fieldLabels[key] || key).join(', ');
  }
  if (!row) return '';
  if (table === 'vehicules') return [row.type, row.filiale, row.statut].filter(Boolean).join(' · ');
  if (table === 'chauffeurs') return row.telephone || '';
  if (table === 'reparations') {
    return [row.date_reparation, row.num_piece, row.montant != null ? row.montant + ' DT' : ''].filter(Boolean).join(' · ');
  }
  if (table === 'carburant') {
    return [
      row.index_fin != null ? 'Compteur ' + Math.round(Number(row.index_fin)) : '',
      Number(row.litres) > 0 ? row.litres + ' L' : '',
      Number(row.montant) > 0 ? row.montant + ' DT' : ''
    ].filter(Boolean).join(' · ');
  }
  return '';
}

async function log(action, table, row, body = null) {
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

async function list() {
  return pool.query(
    'SELECT id, created_at, action, entite, enregistrement_id, libelle, details FROM historique ORDER BY id DESC LIMIT 300'
  );
}

async function clear() {
  return pool.query('DELETE FROM historique');
}

async function remove(id) {
  return pool.query('DELETE FROM historique WHERE id = $1', [id]);
}

module.exports = { log, list, clear, remove };
