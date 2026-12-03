// backend/routes/me.js
const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const authenticateToken = require('../middleware/auth');

router.use(authenticateToken);

async function loadProfile(userId) {
  const [rows] = await pool.execute(
    'SELECT name, email, location, bio, created_at FROM `user` WHERE user_id = ? LIMIT 1',
    [userId]
  );
  const r = rows[0];
  return {
    name: r.name || '',
    email: r.email,
    location: r.location || '',
    bio: r.bio || '',
    memberSince: r.created_at
      ? new Date(r.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : '',
  };
}

// GET /api/me - the logged-in user's profile
router.get('/', async (req, res) => {
  try {
    res.json(await loadProfile(req.user.user_id));
  } catch (err) {
    console.error('GET /api/me error', err.message);
    res.status(500).json({ message: 'Error loading profile.' });
  }
});

// PUT /api/me - update name, location and bio. The email address cannot be changed here.
router.put('/', async (req, res) => {
  const body = req.body || {};
  const fields = { name: 255, location: 255, bio: 2000 };
  const updates = [];
  const values = [];
  for (const [key, max] of Object.entries(fields)) {
    if (body[key] === undefined) continue;
    const value = String(body[key] ?? '').trim();
    if (value.length > max) {
      return res.status(400).json({ message: `${key} must be at most ${max} characters.` });
    }
    updates.push(`${key} = ?`);
    values.push(value || null);
  }

  try {
    if (updates.length) {
      await pool.execute(
        `UPDATE \`user\` SET ${updates.join(', ')} WHERE user_id = ?`,
        [...values, req.user.user_id]
      );
    }
    res.json(await loadProfile(req.user.user_id));
  } catch (err) {
    console.error('PUT /api/me error', err.message);
    res.status(500).json({ message: 'Error saving profile.' });
  }
});

module.exports = router;
