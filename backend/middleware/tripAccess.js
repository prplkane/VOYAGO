// backend/middleware/tripAccess.js
const pool = require('../config/database');

/**
 * Allow the request only if the logged-in user has accepted membership of `req.params.tripId`.
 * Run after authenticateToken. Sets `req.membership = { role, status }`.
 */
async function requireTripMember(req, res, next) {
  const tripId = Number(req.params.tripId);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return res.status(400).json({ message: 'Invalid trip id.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT role, status FROM trip_membership
       WHERE trip_id = ? AND user_id = ? AND status = 'accepted' LIMIT 1`,
      [tripId, req.user.user_id]
    );
    if (!rows.length) {
      return res.status(403).json({ message: 'Access denied. You are not a member of this trip.' });
    }
    req.membership = rows[0];
    next();
  } catch (err) {
    console.error('Trip access check failed:', err.message);
    res.status(500).json({ message: 'Error checking trip access.' });
  }
}

module.exports = requireTripMember;
