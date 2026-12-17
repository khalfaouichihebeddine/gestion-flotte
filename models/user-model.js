const { pool } = require('./database');

async function findActiveByEmail(email) {
  const result = await pool.query(
    'SELECT id, email, password_hash, role FROM users WHERE LOWER(email) = LOWER($1) AND active = TRUE',
    [email.trim()]
  );
  return result.rows[0] || null;
}

async function findActiveById(id) {
  const result = await pool.query(
    'SELECT id, role FROM users WHERE id = $1 AND active = TRUE',
    [id]
  );
  return result.rows[0] || null;
}

async function create(email, passwordHash, role) {
  const result = await pool.query(
    'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, email, role, active',
    [email.trim(), passwordHash, role]
  );
  return result.rows[0];
}

async function disable(email) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(741852965)');
    const userResult = await client.query(
      'SELECT id, email, role, active FROM users WHERE LOWER(email) = LOWER($1) FOR UPDATE',
      [email.trim()]
    );
    const user = userResult.rows[0];
    if (!user) throw new Error('No user found with that email.');

    if (user.active && user.role === 'admin') {
      const admins = await client.query(
        "SELECT id FROM users WHERE role = 'admin' AND active = TRUE FOR UPDATE"
      );
      if (admins.rowCount <= 1) throw new Error('Cannot disable the last active administrator.');
    }

    const result = await client.query(
      'UPDATE users SET active = FALSE WHERE id = $1 RETURNING id, email, role, active',
      [user.id]
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('User update rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { findActiveByEmail, findActiveById, create, disable };
