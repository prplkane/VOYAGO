// backend/routes/ai.js
const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const authenticateToken = require('../middleware/auth');

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;

// Each request costs Gemini quota, so keep it to logged-in users and a modest rate.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many AI requests. Please wait a minute.' },
});

router.post('/ask', authenticateToken, aiLimiter, async (req, res) => {
  if (!genAI) {
    return res.status(503).json({ success: false, message: 'The AI assistant is not configured (GEMINI_API_KEY).' });
  }

  const tripLocation = String(req.body.tripLocation || '').trim();
  const userQuery = String(req.body.userQuery || '').trim();
  if (!tripLocation || !userQuery) {
    return res.status(400).json({ success: false, message: 'Missing location or query' });
  }
  if (tripLocation.length > 200 || userQuery.length > 500) {
    return res.status(400).json({ success: false, message: 'Location or query is too long.' });
  }

  try {
    const model = genAI.getGenerativeModel({
      model: MODEL,
      generationConfig: { responseMimeType: 'application/json' },
    });

    const prompt = `
      You are a local travel guide expert.
      CONTEXT: The user is planning a trip to: ${JSON.stringify(tripLocation)}.
      USER QUERY: ${JSON.stringify(userQuery)}

      INSTRUCTIONS:
      1. Provide exactly 3 recommendations.
      2. Return ONLY a JSON array.

      REQUIRED JSON STRUCTURE:
      [
        {
          "name": "Name",
          "description": "Short description (max 20 words)",
          "location": "Address/Area",
          "cost": "$ - $$$",
          "type": "Food" | "Activity" | "Sight"
        }
      ]
    `;

    const result = await model.generateContent(prompt);
    const recommendations = JSON.parse(result.response.text());
    if (!Array.isArray(recommendations)) throw new Error('Model did not return a JSON array');

    res.json({ success: true, recommendations });
  } catch (error) {
    console.error('AI Error:', error.message);
    res.status(502).json({ success: false, message: 'The AI service could not answer. Please try again.' });
  }
});

module.exports = router;
