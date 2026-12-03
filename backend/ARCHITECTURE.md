# Backend routes

`server.js` loads `.env`, refuses to start without `JWT_SECRET`, and mounts the routers below. When `frontend/dist` exists, it also serves the built frontend.

Every `/api` route except sign-up and login needs `Authorization: Bearer <token>`. That check is in `middleware/auth.js`. The trip sub-routers also run `middleware/tripAccess.js`, which answers 403 unless the caller is an accepted member of that trip.

```
/api/auth                      auth.js
  POST /create-account            sign up (rate-limited, password >= 8 chars)
  POST /login                     log in (rate-limited)

/api/me                        me.js
  GET  /                          own profile
  PUT  /                          update name, location, bio

/api/trips                     trips.js
  GET    /                        trips you belong to
  GET    /budget/all              budget totals across your trips
  POST   /                        create a trip (you become organizer)
  GET    /:tripId                 one trip
  PATCH  /:tripId                 edit a trip
  DELETE /:tripId                 delete a trip (organizer or admin)

  /:tripId/members             members.js
    GET    /                      members of the trip
    POST   /:userId/accept        accept your own pending invitation
    PATCH  /:userId               change a role (organizer only)
    PUT    /:userId/budget        set a member's budget goal
    DELETE /:membershipId         remove a member, or leave

  /:tripId/events              events.js
    GET / POST / PATCH /:eventId / DELETE /:eventId

  /:tripId/invitations         invitations.js
    POST   /                      invite by user id or email

  /:tripId/budget              budget.js
    GET / POST / DELETE /:expenseId

/api/invitations               invitation-actions.js
  GET  /                          your pending invitations
  POST /:invitationId/respond     accept or decline

/api/notifications             notifications.js
  GET  /  ·  PATCH /:id/read  ·  POST /:id/respond

/api/users                     users.js
  GET  /?q=<email>                exact email match, returns id, name, email

/api/calendar                  calendar.js
  GET  /events                    events across your trips

/api/gmail                     gmail.js
  GET  /status  ·  GET /connect  ·  GET /callback
  POST /scan  ·  POST /search  ·  DELETE /disconnect

/api/ai                        ai.js
  POST /ask                       Gemini suggestions (needs GEMINI_API_KEY)

/maps                          mapsExport.js
  GET  /export?payload=<json>     KML file built from the payload (reads no data)

/health                        health check
```

Sub-routers are created with `express.Router({ mergeParams: true })` so they can read `:tripId`.

## Gmail import

1. `GET /api/gmail/connect` returns a Google consent URL. Its `state` is a 10-minute JWT with `purpose: 'gmail-connect'`.
2. Google redirects to `/api/gmail/callback`. The backend checks the state and stores the tokens in `user.gmail_tokens`. It then posts a message to the popup's opener, limited to `FRONTEND_URL`.
3. `POST /api/gmail/scan` and `POST /api/gmail/search` send the stored tokens to the Python extractor at `EXTRACTOR_URL`. They return only bookings the user has not imported yet.

## Other services

- `services/geocoding.js` geocodes trip and event locations with OpenStreetMap Nominatim.
- `config/database.js` is a `mysql2` pool. DATE columns come back as `YYYY-MM-DD` strings, so trip dates do not shift by a day.
