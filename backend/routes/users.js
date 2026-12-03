// backend/routes/users.js
const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const authenticateToken = require('../middleware/auth');

/**
 * GET /api/users?query=<email>
 * Look up an account by its exact email address (case-insensitive), for inviting people to a trip.
 * Returns [] or [{ id, name, email }]. It never lists all users.
 */
router.get('/', authenticateToken, async (req, res) => {
  const email = String(req.query.query || '').trim().toLowerCase();
  if (!email) return res.json([]);

  try {
    const [rows] = await pool.execute(
      'SELECT user_id, name, email FROM `user` WHERE LOWER(email) = ? LIMIT 1',
      [email]
    );
    res.json(rows.map(r => ({ id: String(r.user_id), name: r.name || r.email, email: r.email })));
  } catch (err) {
    console.error('GET /api/users error', err.message);
    res.status(500).json({ error: 'Error looking up user.' });
  }
});

module.exports = router;
