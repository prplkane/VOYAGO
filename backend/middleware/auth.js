// backend/middleware/auth.js
const jwt = require('jsonwebtoken');
const pool = require('../config/database');

/**
 * Require a valid login token (`Authorization: Bearer <token>`) and attach
 * `req.user = { user_id, email }` for an account that still exists.
 */
async function authenticateToken(req, res, next) {
  const match = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  // 401 means "log in again"; routes answer 403 when a logged-in user lacks access.
  let decoded;
  try {
    decoded = jwt.verify(match[1], process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }

  // Tokens issued for other purposes (such as the Gmail OAuth state) are not login tokens.
  if (decoded.purpose || !decoded.user_id) {
    return res.status(401).json({ message: 'Invalid token.' });
  }

  try {
    const [rows] = await pool.execute(
      'SELECT user_id, email FROM `user` WHERE user_id = ? LIMIT 1',
      [decoded.user_id]
    );
    if (!rows.length) {
      return res.status(401).json({ message: 'Account not found.' });
    }
    req.user = { user_id: Number(rows[0].user_id), email: rows[0].email };
    next();
  } catch (err) {
    console.error('Database error during authentication:', err.message);
    res.status(500).json({ message: 'Database error during authentication.' });
  }
}

module.exports = authenticateToken;
