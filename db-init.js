require('dotenv').config();

const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

async function initializeDatabase() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be set in .env before initializing the database.');
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let client;
  const appliedMigrations = [];
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(741852963)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = (await fs.readdir(migrationsDir))
      .filter(name => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
      .sort((a, b) => Number(a.match(/^\d+/)[0]) - Number(b.match(/^\d+/)[0]));

    for (let index = 1; index < files.length; index += 1) {
      if (files[index].match(/^\d+/)[0] === files[index - 1].match(/^\d+/)[0]) {
        throw new Error('Duplicate migration version: ' + files[index].match(/^\d+/)[0]);
      }
    }

    const appliedResult = await client.query('SELECT version FROM schema_migrations');
    const appliedVersions = new Set(appliedResult.rows.map(row => row.version));

    for (const file of files) {
      const version = file.match(/^\d+/)[0];
      if (appliedVersions.has(version)) continue;

      const migration = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      await client.query(migration);
      await client.query(
        'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
        [version, file]
      );
      appliedMigrations.push(file);
    }

    await client.query('COMMIT');
    if (appliedMigrations.length) {
      for (const file of appliedMigrations) console.log('Applied migration ' + file);
    } else {
      console.log('Database schema is up to date.');
    }
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Database migration rollback failed:', rollbackError.message);
      }
    }
    throw error;
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

initializeDatabase().catch(error => {
  console.error('Database initialization failed:', error.message);
  process.exitCode = 1;
});
