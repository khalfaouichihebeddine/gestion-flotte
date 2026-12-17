require('dotenv').config();

const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

async function initializeDatabase() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be set in .env before initializing the database.');
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const schema = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
    await pool.query(schema);
    console.log('PostgreSQL schema initialized.');
  } finally {
    await pool.end();
  }
}

initializeDatabase().catch(error => {
  console.error('Database initialization failed:', error.message);
  process.exitCode = 1;
});
