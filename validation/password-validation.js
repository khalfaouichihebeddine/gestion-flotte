const commonPasswords = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'azerty123',
  'azertyuiop',
  'qwerty123',
  'admin1234',
  'motdepasse',
  'letmein123'
]);

function validateDriverPassword(password) {
  if (typeof password !== 'string' || password.trim().length < 8) {
    const error = new Error('Le mot de passe doit contenir au moins 8 caractères.');
    error.status = 400;
    throw error;
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    const error = new Error('Le mot de passe ne peut pas dépasser 72 octets.');
    error.status = 400;
    throw error;
  }
  if (commonPasswords.has(password.trim().toLowerCase())) {
    const error = new Error('Ce mot de passe est trop courant. Choisissez-en un autre.');
    error.status = 400;
    throw error;
  }
  return password;
}

module.exports = { validateDriverPassword };
