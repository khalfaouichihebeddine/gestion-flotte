const bcrypt = require('bcryptjs');
const { pool } = require('./database');
const userModel = require('./user-model');

const bcryptRounds = 12;
let dummyPasswordHashPromise;

async function compareDummyPassword(password) {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = bcrypt.hash('nonexistent-account-password', bcryptRounds);
  }
  await bcrypt.compare(password, await dummyPasswordHashPromise);
}

async function authenticate(email, password) {
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const user = await userModel.findActiveByEmail(email);
  if (!user) {
    await compareDummyPassword(password);
    return null;
  }

  const isLocked = user.locked_until && new Date(user.locked_until).getTime() > Date.now();
  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (isLocked || !passwordMatches) {
    if (!isLocked) await userModel.recordFailedLogin(user.id);
    return null;
  }

  const resetResult = await userModel.resetLoginFailures(user.id);
  if (!resetResult.rowCount) return null;
  return { id: String(user.id), role: user.role };
}

async function ensureBootstrapAdmin() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(741852964)');
    const result = await client.query('SELECT EXISTS (SELECT 1 FROM users) AS has_users');
    if (!result.rows[0].has_users) {
      const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, bcryptRounds);
      await client.query(
        'INSERT INTO users (email, password_hash, role, active) VALUES ($1, $2, $3, TRUE)',
        [process.env.ADMIN_EMAIL.trim(), passwordHash, 'admin']
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Bootstrap administrator rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { authenticate, ensureBootstrapAdmin };
