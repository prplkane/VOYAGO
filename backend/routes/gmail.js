// backend/routes/gmail.js
const express = require('express');
const router = express.Router();
const { google } = require('googleapis');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const pool = require('../config/database');
const authenticateToken = require('../middleware/auth');

const EXTRACTOR_URL = process.env.EXTRACTOR_URL || 'http://localhost:8000';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
// Read-only: the extractor only lists and reads booking emails.
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];

// One OAuth client per request: a shared client would carry one user's credentials into another's request.
function makeOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

async function loadTokens(userId) {
  const [rows] = await pool.execute('SELECT gmail_tokens FROM `user` WHERE user_id = ?', [userId]);
  if (!rows.length || !rows[0].gmail_tokens) return null;
  const stored = rows[0].gmail_tokens;
  return typeof stored === 'string' ? JSON.parse(stored) : stored;
}

async function saveTokens(userId, tokens) {
  await pool.execute(
    'UPDATE `user` SET gmail_tokens = ? WHERE user_id = ?',
    [tokens ? JSON.stringify(tokens) : null, userId]
  );
}

// Page shown in the OAuth popup: tell the opener what happened, then close.
function popupResult(res, type) {
  const target = JSON.stringify(FRONTEND_URL);
  res.send(`<script>
    if (window.opener) window.opener.postMessage({ type: '${type}' }, ${target});
    window.close();
  </script>`);
}

// GET /api/gmail/status - is Gmail connected, and are the stored tokens still accepted?
router.get('/status', authenticateToken, async (req, res) => {
  try {
    const tokens = await loadTokens(req.user.user_id);
    if (!tokens) return res.json({ connected: false, email: null, needs_reauth: false });

    const client = makeOAuthClient();
    client.setCredentials(tokens);
    try {
      const gmail = google.gmail({ version: 'v1', auth: client });
      const profile = await gmail.users.getProfile({ userId: 'me' });
      return res.json({ connected: true, email: profile.data.emailAddress, needs_reauth: false });
    } catch (error) {
      if (error.code === 401 || error.code === 400) {
        return res.json({ connected: false, email: null, needs_reauth: true });
      }
      throw error;
    }
  } catch (error) {
    console.error('Gmail status check error:', error.message);
    res.status(500).json({ error: 'Failed to check Gmail connection status' });
  }
});

// GET /api/gmail/connect - the Google consent URL. The state is a short-lived token naming the user.
router.get('/connect', authenticateToken, (req, res) => {
  const state = jwt.sign(
    { user_id: req.user.user_id, purpose: 'gmail-connect' },
    process.env.JWT_SECRET,
    { expiresIn: '10m' }
  );
  const url = makeOAuthClient().generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent',
    state,
  });
  res.json({ url });
});

// GET /api/gmail/callback - Google redirects here after consent.
router.get('/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code || !state) throw new Error('Missing code or state');

    const claims = jwt.verify(String(state), process.env.JWT_SECRET);
    if (claims.purpose !== 'gmail-connect' || !claims.user_id) throw new Error('Invalid state');

    const { tokens } = await makeOAuthClient().getToken(String(code));
    await saveTokens(claims.user_id, tokens);
    popupResult(res, 'GMAIL_CONNECTED');
  } catch (error) {
    console.error('Gmail OAuth callback error:', error.message);
    popupResult(res, 'GMAIL_ERROR');
  }
});

/**
 * Ask the extractor service for bookings and drop the ones this user has already imported.
 * `query` is a Gmail search string, or null for the default scan of known booking senders.
 */
async function findNewBookings(userId, query) {
  const tokens = await loadTokens(userId);
  if (!tokens) return null;

  const credentials = {
    ...tokens,
    client_id: process.env.GOOGLE_CLIENT_ID,
    client_secret: process.env.GOOGLE_CLIENT_SECRET,
    token_uri: 'https://oauth2.googleapis.com/token',
  };
  const response = query
    ? await axios.post(`${EXTRACTOR_URL}/search`, { credentials_dict: credentials, query })
    : await axios.post(`${EXTRACTOR_URL}/scan`, { credentials_dict: credentials });

  const [existingRows] = await pool.execute(
    `SELECT JSON_UNQUOTE(JSON_EXTRACT(ie.details, '$.id')) AS emailId
     FROM itinerary_event ie
     JOIN trip_membership tm ON ie.trip_id = tm.trip_id
     WHERE tm.user_id = ? AND JSON_EXTRACT(ie.details, '$.id') IS NOT NULL`,
    [userId]
  );
  const importedIds = new Set(existingRows.map(row => row.emailId));
  return response.data.filter(booking => booking.id && !importedIds.has(booking.id));
}

// POST /api/gmail/scan - scan recent mail from known booking senders
router.post('/scan', authenticateToken, async (req, res) => {
  try {
    const bookings = await findNewBookings(req.user.user_id, null);
    if (!bookings) return res.status(404).json({ message: 'Gmail connection not found.' });
    res.json(bookings);
  } catch (error) {
    console.error('Gmail scan error:', error.message);
    res.status(500).json({ message: 'Failed to scan Gmail' });
  }
});

// POST /api/gmail/search - search mail with a Gmail query string
router.post('/search', authenticateToken, async (req, res) => {
  const query = String(req.body.query || '').trim();
  if (!query) return res.status(400).json({ message: 'A search query is required.' });
  if (query.length > 300) return res.status(400).json({ message: 'The search query is too long.' });

  try {
    const bookings = await findNewBookings(req.user.user_id, query);
    if (!bookings) return res.status(404).json({ message: 'Gmail connection not found.' });
    res.json(bookings);
  } catch (error) {
    console.error('Gmail search error:', error.message);
    res.status(500).json({ message: 'Failed to search Gmail' });
  }
});

// DELETE /api/gmail/disconnect - forget the stored Gmail tokens
router.delete('/disconnect', authenticateToken, async (req, res) => {
  try {
    await saveTokens(req.user.user_id, null);
    res.json({ message: 'Gmail disconnected successfully' });
  } catch (error) {
    console.error('Gmail disconnect error:', error.message);
    res.status(500).json({ error: 'Failed to disconnect Gmail' });
  }
});

module.exports = router;
