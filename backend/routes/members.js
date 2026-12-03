// backend/routes/members.js
const express = require('express');
// CRITICAL: mergeParams allows us to access :tripId from parent router (trips.js)
const router = express.Router({ mergeParams: true }); 
const pool = require('../config/database');
const requireTripMember = require('../middleware/tripAccess');

// Columns returned for a member. Never select u.*: the user row holds the password hash and Gmail tokens.
const MEMBER_COLUMNS = `tm.membership_id, tm.user_id, tm.role, tm.status, tm.budget_goal,
       tm.invited_email, u.name, u.email`;

/**
 * @route   GET /api/trips/:tripId/members
 * @desc    Get all members for a specific trip
 */
router.get('/', requireTripMember, async (req, res) => {
  const { tripId } = req.params;

  try {
    const [rows] = await pool.execute(
      `SELECT ${MEMBER_COLUMNS}
       FROM trip_membership tm
       LEFT JOIN user u ON u.user_id = tm.user_id
       WHERE tm.trip_id = ?`,
      [tripId]
    );

    const normalized = rows.map(r => ({
      id: r.membership_id,
      user_id: r.user_id,
      name: r.name ?? r.email ?? r.invited_email ?? 'Pending User',
      email: r.email ?? r.invited_email ?? 'Pending Email',
      role: r.role,
      status: r.status,
      budget_goal: parseFloat(r.budget_goal) || 1000.00,
    }));

    res.status(200).json(normalized);
  } catch (err) {
    console.error('GET members error', err && err.stack ? err.stack : err);
    res.status(500).json({ message: 'Error fetching members.' });
  }
});

/**
 * @route   POST /api/trips/:tripId/members/:userId/accept
 * @desc    Accept invitation to join trip
 */
router.post('/:userId/accept', async (req, res) => {
  const { tripId, userId } = req.params;
  const authEmail = req.user.email.toLowerCase();

  if (String(userId) !== String(req.user.user_id)) {
    return res.status(403).json({ message: 'You can only accept invites for your own account.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Only a pending invitation can be accepted: either an invited membership row
    // or an email invitation addressed to this account.
    const [updated] = await conn.execute(
      `UPDATE trip_membership SET status = 'accepted', responded_at = NOW()
       WHERE trip_id = ? AND user_id = ? AND status = 'invited'`,
      [tripId, userId]
    );

    if (updated.affectedRows === 0) {
      const [invRows] = await conn.execute(
        `SELECT invitation_id, invited_by_user_id FROM invitations
         WHERE trip_id = ? AND LOWER(invited_email) = ? AND status = 'pending' LIMIT 1`,
        [tripId, authEmail]
      );
      const [already] = await conn.execute(
        `SELECT 1 FROM trip_membership WHERE trip_id = ? AND user_id = ? LIMIT 1`,
        [tripId, userId]
      );
      if (!invRows.length || already.length) {
        await conn.rollback();
        return res.status(403).json({ message: 'No pending invitation for this trip.' });
      }
      await conn.execute(
        `INSERT INTO trip_membership (trip_id, user_id, role, status, invited_by_user_id, invited_at, responded_at)
         VALUES (?, ?, 'member', 'accepted', ?, NOW(), NOW())`,
        [tripId, userId, invRows[0].invited_by_user_id]
      );
      await conn.execute(
        `UPDATE invitations SET status = 'accepted', responded_at = NOW() WHERE invitation_id = ?`,
        [invRows[0].invitation_id]
      );
    }

    await conn.commit();

    // return refreshed members
    const [rows] = await pool.execute(
      `SELECT ${MEMBER_COLUMNS} FROM trip_membership tm
       LEFT JOIN user u ON u.user_id = tm.user_id WHERE tm.trip_id = ?`,
      [tripId]
    );

    const normalized = rows.map(r => ({
      id: r.membership_id,
      user_id: r.user_id,
      name: r.name ?? null,
      email: r.email ?? r.invited_email ?? null,
      role: r.role,
      status: r.status,
    }));

    res.status(200).json({ success: true, members: normalized });
  } catch (err) {
    await conn.rollback();
    console.error('POST accept invite error', err && (err.stack || err.message) ? (err.stack || err.message) : err);
    res.status(500).json({ message: 'Error accepting invite.' });
  } finally {
    conn.release();
  }
});

/**
 * @route   PATCH /api/trips/:tripId/members/:userId
 * @desc    Update member role (organizer/admin only)
 */
router.patch('/:userId', requireTripMember, async (req, res) => {
  const { tripId, userId } = req.params;
  const { role } = req.body; // Expecting { "role": "admin" }

  // Validate role
  const validRoles = ['organizer', 'admin', 'member', 'viewer'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ message: 'Invalid role specified.' });
  }

  const conn = await pool.getConnection();
  try {
    // Check Permissions: Requester must be Owner or Organizer
    const [requester] = await conn.execute(
      `SELECT role FROM trip_membership WHERE trip_id = ? AND user_id = ?`,
      [tripId, req.user.user_id]
    );

    if (!requester.length || !['owner', 'organizer'].includes(requester[0].role)) {
      return res.status(403).json({ message: 'Only Owners and Organizers can change roles.' });
    }

    // Update the target user's role
    const [result] = await conn.execute(
      `UPDATE trip_membership SET role = ? WHERE trip_id = ? AND user_id = ?`,
      [role, tripId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Member not found.' });
    }

    res.json({ message: 'Member role updated successfully.', userId, newRole: role });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error updating role.' });
  } finally {
    conn.release();
  }
});

/**
 * @route   PUT /api/trips/:tripId/members/:userId/budget
 * @desc    Update a member's budget goal
 */
router.put('/:userId/budget', requireTripMember, async (req, res) => {
  const { tripId, userId } = req.params;
  const { budget_goal } = req.body;

  // Validate budget_goal
  if (budget_goal === undefined || isNaN(budget_goal) || budget_goal < 0) {
    return res.status(400).json({ message: 'Invalid budget_goal value.' });
  }

  try {
    // Check if user is updating their own budget or is an organizer
    const [requester] = await pool.execute(
      `SELECT role FROM trip_membership WHERE trip_id = ? AND user_id = ?`,
      [tripId, req.user.user_id]
    );

    if (!requester.length) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const isOrganizer = ['owner', 'organizer'].includes(requester[0].role);
    const isOwnBudget = String(userId) === String(req.user.user_id);

    if (!isOrganizer && !isOwnBudget) {
      return res.status(403).json({ message: 'You can only update your own budget.' });
    }

    // Update the budget_goal
    const [result] = await pool.execute(
      `UPDATE trip_membership SET budget_goal = ? WHERE trip_id = ? AND user_id = ?`,
      [budget_goal, tripId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Member not found.' });
    }

    res.json({ 
      message: 'Budget updated successfully.', 
      userId, 
      budget_goal: parseFloat(budget_goal) 
    });
  } catch (err) {
    console.error('Update budget error:', err);
    res.status(500).json({ message: 'Error updating budget.' });
  }
});

/**
 * @route   DELETE /api/trips/:tripId/members/:membershipId
 * @desc    Remove a member (or leave a trip)
 */
router.delete('/:membershipId', requireTripMember, async (req, res) => {
  const { tripId, membershipId } = req.params;
  const requesterUserId = req.user.user_id;
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // 1. Get the membership details (FIX: use membership_id)
    const [targetRows] = await connection.execute(
      `SELECT * FROM trip_membership WHERE membership_id = ? AND trip_id = ?`,
      [membershipId, tripId]
    );
    if (targetRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Membership not found.' });
    }
    const targetMembership = targetRows[0];
    
    // 2. Get the requester's role
    const [requesterRows] = await connection.execute(
      `SELECT * FROM trip_membership WHERE user_id = ? AND trip_id = ?`,
      [requesterUserId, tripId]
    );
    if (requesterRows.length === 0) {
      await connection.rollback();
      return res.status(403).json({ message: 'Access denied.' });
    }
    const requesterMembership = requesterRows[0];

    // 3. Rules
    // Rule A: Organizer cannot leave (must delete trip)
    if (targetMembership.role === 'organizer' && String(targetMembership.user_id) === String(requesterUserId)) {
      await connection.rollback();
      return res.status(403).json({ message: 'Organizer cannot leave the trip. You must delete the trip instead.' });
    }
    
    // Rule B: Must be organizer OR deleting self
    const isOrganizer = requesterMembership.role === 'organizer' || requesterMembership.role === 'owner';
    const isDeletingSelf = String(targetMembership.user_id) === String(requesterUserId);

    if (isOrganizer || isDeletingSelf) {
      // FIX: use membership_id
      await connection.execute(
        `DELETE FROM trip_membership WHERE membership_id = ?`,
        [membershipId]
      );
      
      // Notification logic: only notify if user was an accepted member (not just invited)
      if (isOrganizer && !isDeletingSelf && targetMembership.status === 'accepted') {
        try {
          await connection.execute(
            `INSERT INTO notifications (recipient_user_id, trip_id, type, title, body, metadata, created_at)
             VALUES (?, ?, 'trip_removed', ?, ?, ?, NOW())`,
            [targetMembership.user_id, tripId, 'Removed from trip', `You have been removed from trip ${tripId}.`, JSON.stringify({})]
          );
        } catch (nErr) { console.warn('Notification failed:', nErr.message); }
      }

    } else {
      await connection.rollback();
      return res.status(403).json({ message: 'You do not have permission to remove this member.' });
    }

    await connection.commit();
    res.status(200).json({ message: 'Member removed successfully.' });

  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Error removing member:', error);
    res.status(500).json({ message: 'Server error removing member.' });
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;