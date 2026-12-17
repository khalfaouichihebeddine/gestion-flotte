const { pool } = require('./database');

const tables = {
  chauffeurs: ['nom', 'telephone', 'email'],
  vehicules: ['matricule', 'type', 'filiale', 'chauffeur_id', 'statut', 'visite_fin', 'visite_debut', 'assurance_fin', 'assurance_debut', 'taxe_fin', 'taxe_debut', 'carte_fin', 'carte_debut', 'prix_litre'],
  reparations: ['vehicule_id', 'date_reparation', 'pieces', 'num_piece', 'montant', 'observation'],
  carburant: ['vehicule_id', 'mois', 'litres', 'montant', 'index_debut', 'index_fin']
};

function getTableColumns(table) {
  if (!Object.prototype.hasOwnProperty.call(tables, table)) {
    const error = new Error('Table inconnue.');
    error.status = 404;
    throw error;
  }
  return tables[table];
}

async function list(table) {
  getTableColumns(table);
  return pool.query('SELECT * FROM ' + table + ' ORDER BY id');
}

async function insert(table, entries, upsert = false) {
  getTableColumns(table);
  const columns = entries.map(([column]) => column);
  const values = entries.map(([, value]) => value);
  const names = columns.join(', ');
  const placeholders = values.map((_, index) => '$' + (index + 1)).join(', ');
  let conflict = '';

  if (upsert) {
    const updates = columns.filter(column => column !== 'vehicule_id' && column !== 'mois');
    conflict = ' ON CONFLICT (vehicule_id, mois) DO UPDATE SET ' +
      updates.map(column => column + ' = EXCLUDED.' + column).join(', ');
  }

  return pool.query(
    'INSERT INTO ' + table + ' (' + names + ') VALUES (' + placeholders + ')' + conflict + ' RETURNING *',
    values
  );
}

async function update(table, entries, id) {
  getTableColumns(table);
  const assignments = entries.map(([column], index) => column + ' = $' + (index + 1)).join(', ');
  const values = entries.map(([, value]) => value);
  values.push(id);

  return pool.query(
    'UPDATE ' + table + ' SET ' + assignments + ' WHERE id = $' + values.length + ' RETURNING *',
    values
  );
}

async function remove(table, id) {
  getTableColumns(table);
  return pool.query('DELETE FROM ' + table + ' WHERE id = $1 RETURNING *', [id]);
}

async function clearDriverAssignments(id) {
  return pool.query('UPDATE vehicules SET chauffeur_id = NULL WHERE chauffeur_id = $1', [id]);
}

module.exports = {
  getTableColumns,
  list,
  insert,
  update,
  remove,
  clearDriverAssignments
};
