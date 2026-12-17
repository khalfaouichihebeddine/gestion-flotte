const validStatuts = ['Actif', 'Non actif', 'En panne'];
const validVehicleTypes = ['Camion', 'Voiture', 'Chariot élévateur'];
const validFiliales = ['CBK', 'CBK Distribution', 'SBE', 'SBPI', 'Avibus'];
const dateColumns = {
  vehicules: [
    'visite_fin',
    'visite_debut',
    'assurance_fin',
    'assurance_debut',
    'taxe_fin',
    'taxe_debut',
    'carte_fin',
    'carte_debut'
  ],
  reparations: ['date_reparation']
};

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function isValidDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

function validateRow(table, body) {
  if (table === 'chauffeurs' && Object.prototype.hasOwnProperty.call(body, 'nom')) {
    if (typeof body.nom !== 'string' || !body.nom.trim()) throw badRequest('Le nom du chauffeur est obligatoire.');
  }
  if (table === 'chauffeurs' && Object.prototype.hasOwnProperty.call(body, 'email') &&
      body.email != null && body.email !== '' &&
      (typeof body.email !== 'string' || body.email !== body.email.trim() ||
       !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email))) {
    throw badRequest('Adresse e-mail du chauffeur invalide.');
  }
  if (table === 'vehicules') {
    if (Object.prototype.hasOwnProperty.call(body, 'matricule') && (typeof body.matricule !== 'string' || !body.matricule.trim())) {
      throw badRequest('Le matricule est obligatoire.');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'statut') && !validStatuts.includes(body.statut)) {
      throw badRequest('Statut de véhicule invalide.');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'type') &&
        body.type != null && body.type !== '' && !validVehicleTypes.includes(body.type)) {
      throw badRequest('Type de véhicule invalide.');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'filiale') &&
        body.filiale != null && body.filiale !== '' && !validFiliales.includes(body.filiale)) {
      throw badRequest('Filiale invalide.');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'prix_litre') &&
        body.prix_litre != null && body.prix_litre !== '') {
      const price = Number(body.prix_litre);
      if (!Number.isFinite(price) || price <= 0 || price > 999999999.999 ||
          Math.abs(price - Number(price.toFixed(3))) > 1e-9) {
        throw badRequest('Le prix par litre doit être positif et comporter au plus 3 décimales.');
      }
    }
  }

  for (const column of dateColumns[table] || []) {
    if (Object.prototype.hasOwnProperty.call(body, column) &&
        body[column] !== null && !isValidDate(body[column])) {
      throw badRequest('La date ' + column + ' doit être une date valide au format YYYY-MM-DD.');
    }
  }

  const nonNegativeCols = table === 'reparations'
    ? ['montant']
    : table === 'carburant'
      ? ['litres', 'montant']
      : [];
  for (const column of nonNegativeCols) {
    if (Object.prototype.hasOwnProperty.call(body, column) && body[column] !== null) {
      const number = Number(body[column]);
      if (!Number.isFinite(number) || number < 0) {
        throw badRequest('La valeur de ' + column + ' doit être un nombre positif ou nul.');
      }
    }
  }
  if (table === 'carburant') {
    for (const column of ['index_debut', 'index_fin']) {
      if (Object.prototype.hasOwnProperty.call(body, column) && body[column] !== null) {
        const number = Number(body[column]);
        if (!Number.isInteger(number) || number < 1) {
          throw badRequest('La valeur de ' + column + ' doit être un entier supérieur ou égal à 1.');
        }
      }
    }
  }
}

module.exports = { badRequest, isValidDate, validateRow };
