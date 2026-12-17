const { pool } = require('../models/database');

async function check(req, res) {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', database: 'ok' });
  } catch (error) {
    console.error('Health check failed:', error.message);
    return res.status(503).json({ status: 'error', database: 'unavailable' });
  }
}

module.exports = { check };
