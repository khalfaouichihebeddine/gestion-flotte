const { pool } = require('./database');

async function findActiveByEmail(email) {
  const result = await pool.query(
    'SELECT id, email, password_hash, role, failed_login_attempts, locked_until ' +
    'FROM users WHERE LOWER(email) = LOWER($1) AND active = TRUE',
    [email.trim()]
  );
  return result.rows[0] || null;
}

async function recordFailedLogin(id) {
  return pool.query(
    `UPDATE users
     SET failed_login_attempts =
           CASE WHEN locked_until IS NOT NULL AND locked_until <= NOW()
             THEN 1 ELSE failed_login_attempts + 1 END,
         locked_until =
           CASE WHEN
             (CASE WHEN locked_until IS NOT NULL AND locked_until <= NOW()
               THEN 1 ELSE failed_login_attempts + 1 END) >= 10
             THEN NOW() + INTERVAL '15 minutes' ELSE NULL END
     WHERE id = $1 AND (locked_until IS NULL OR locked_until <= NOW())`,
    [id]
  );
}

async function resetLoginFailures(id) {
  return pool.query(
    'UPDATE users SET failed_login_attempts = 0, locked_until = NULL ' +
    'WHERE id = $1 AND active = TRUE AND (locked_until IS NULL OR locked_until <= NOW())',
    [id]
  );
}

async function invalidateSessions(userId) {
  return pool.query(
    `DELETE FROM "app_sessions" WHERE "sess"->>'userId' = $1`,
    [String(userId)]
  );
}

async function findActiveById(id) {
  const result = await pool.query(
    'SELECT id, email, role FROM users WHERE id = $1 AND active = TRUE',
    [id]
  );
  return result.rows[0] || null;
}

async function findChauffeurIdByName(name) {
  const result = await pool.query(
    'SELECT id FROM chauffeurs WHERE LOWER(nom) = LOWER($1)',
    [name.trim()]
  );
  return result.rows[0] ? result.rows[0].id : null;
}

async function listDriverAccess() {
  const result = await pool.query(
    `SELECT chauffeur_id, email, active
     FROM users
     WHERE role = 'driver' AND chauffeur_id IS NOT NULL
     ORDER BY chauffeur_id`
  );
  return result.rows;
}

async function create(email, passwordHash, role, chauffeurId = null) {
  const result = await pool.query(
    'INSERT INTO users (email, password_hash, role, chauffeur_id) VALUES ($1, $2, $3, $4) RETURNING id, email, role, active, chauffeur_id',
    [email.trim(), passwordHash, role, chauffeurId]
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
    await client.query(
      `DELETE FROM "app_sessions" WHERE "sess"->>'userId' = $1`,
      [String(user.id)]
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

async function createDriverAccess(chauffeurId, email, passwordHash) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const chauffeurResult = await client.query(
      'SELECT id FROM chauffeurs WHERE id = $1 FOR UPDATE',
      [chauffeurId]
    );
    if (!chauffeurResult.rows[0]) {
      const error = new Error('Chauffeur introuvable.');
      error.status = 404;
      throw error;
    }

    const existing = await client.query(
      "SELECT id, active FROM users WHERE chauffeur_id = $1 AND role = 'driver' FOR UPDATE",
      [chauffeurId]
    );
    if (existing.rows[0]) {
      const error = new Error('Un accès conducteur existe déjà pour ce chauffeur.');
      error.status = 409;
      throw error;
    }

    await client.query('UPDATE chauffeurs SET email = $1 WHERE id = $2', [email, chauffeurId]);
    const result = await client.query(
      `INSERT INTO users (email, password_hash, role, active, chauffeur_id)
       VALUES ($1, $2, 'driver', TRUE, $3)
       RETURNING id, email, role, active, chauffeur_id`,
      [email, passwordHash, chauffeurId]
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Driver access creation rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function resetDriverPassword(chauffeurId, passwordHash) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userResult = await client.query(
      `SELECT users.id, users.role, users.active, chauffeurs.email
       FROM users
       JOIN chauffeurs ON chauffeurs.id = users.chauffeur_id
       WHERE users.chauffeur_id = $1 AND users.role = 'driver'
       FOR UPDATE OF users, chauffeurs`,
      [chauffeurId]
    );
    const user = userResult.rows[0];
    if (!user) {
      const error = new Error('Compte conducteur introuvable.');
      error.status = 404;
      throw error;
    }
    if (!user.email) {
      const error = new Error('Ajoutez une adresse e-mail au chauffeur avant de réinitialiser son accès.');
      error.status = 400;
      throw error;
    }

    const result = await client.query(
      'UPDATE users SET email = $1, password_hash = $2, failed_login_attempts = 0, locked_until = NULL WHERE id = $3 ' +
      'RETURNING id, email, role, active',
      [user.email, passwordHash, user.id]
    );
    await client.query(
      `DELETE FROM "app_sessions" WHERE "sess"->>'userId' = $1`,
      [String(user.id)]
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Password reset rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function disableDriverAccount(chauffeurId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userResult = await client.query(
      "SELECT id FROM users WHERE chauffeur_id = $1 AND role = 'driver' FOR UPDATE",
      [chauffeurId]
    );
    const user = userResult.rows[0];
    if (!user) {
      const error = new Error('Compte conducteur introuvable.');
      error.status = 404;
      throw error;
    }
    await client.query('UPDATE users SET active = FALSE WHERE id = $1', [user.id]);
    await client.query(
      `DELETE FROM "app_sessions" WHERE "sess"->>'userId' = $1`,
      [String(user.id)]
    );
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Driver account disable rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function enableDriverAccount(chauffeurId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userResult = await client.query(
      "SELECT id FROM users WHERE chauffeur_id = $1 AND role = 'driver' FOR UPDATE",
      [chauffeurId]
    );
    const user = userResult.rows[0];
    if (!user) {
      const error = new Error('Compte conducteur introuvable.');
      error.status = 404;
      throw error;
    }
    const result = await client.query(
      'UPDATE users SET active = TRUE, failed_login_attempts = 0, locked_until = NULL WHERE id = $1 ' +
      'RETURNING id, email, role, active',
      [user.id]
    );
    await client.query(
      `DELETE FROM "app_sessions" WHERE "sess"->>'userId' = $1`,
      [String(user.id)]
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Driver account enable rollback failed:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  findActiveByEmail,
  findActiveById,
  findChauffeurIdByName,
  listDriverAccess,
  recordFailedLogin,
  resetLoginFailures,
  invalidateSessions,
  create,
  createDriverAccess,
  disable,
  resetDriverPassword,
  disableDriverAccount,
  enableDriverAccount
};
