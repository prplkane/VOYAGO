# Voyago

[![Tests](https://github.com/prplkane/VOYAGO/actions/workflows/tests.yml/badge.svg)](https://github.com/prplkane/VOYAGO/actions/workflows/tests.yml)

Voyago is a group trip planner. You create a trip, invite the people going, and keep the itinerary, calendar and shared budget in one place. It can also import flight and hotel confirmations from Gmail.

A three-person team built Voyago in 2025 as its capstone for CIS 440, Capstone in Information Systems, at Arizona State University's W. P. Carey School of Business. This repository is a cleaned-up copy of the team's code with a fresh history.

[![Promo video](https://img.youtube.com/vi/dPgzqG6LOFA/0.jpg)](https://youtu.be/dPgzqG6LOFA)

## Features

- **Trips:** a name, dates and a destination. The destination is geocoded with OpenStreetMap Nominatim.
- **Members and invitations:** invite people by email, including people who have not signed up yet. An invitation links to their account when they register. Roles are organizer, admin, member and viewer.
- **Itinerary:** flights, hotels, activities and other events on each trip, plus a calendar of the events across all your trips.
- **Shared budget:** a trip budget, per-member goals, and expenses with a payer and a split, so you can see who owes whom.
- **Map export:** download a trip's places as a KML file for Google Maps or Google Earth.
- **Gmail import (optional):** connect Gmail with read-only access. The Python extractor finds booking confirmations so you can add them to a trip.
- **AI suggestions (optional):** ask Google Gemini for ideas about the trip's destination.

## Stack

| Part | Built with |
| --- | --- |
| `frontend/` | React 19, Vite 7, React Bootstrap, React Router |
| `backend/` | Node.js, Express 4, MySQL 8 via `mysql2`, JWT auth, bcrypt, rate limiting |
| `email_extractor/` | Python, FastAPI, Gmail API, spaCy, BeautifulSoup |

Route layout: [backend/ARCHITECTURE.md](backend/ARCHITECTURE.md).

## Running it with Docker

This is the quickest way to try it. You need Docker only.

```sh
cp backend/env.example backend/.env    # then set JWT_SECRET in backend/.env
docker compose up --build
```

Open http://localhost:3000. Compose starts three containers:

- MySQL, with the schema loaded on first start
- the web app: the API serving the built frontend
- the email extractor, which only the web app can reach

Settings such as the Google and Gemini keys come from `backend/.env`; compose sets the database and service addresses itself. To start over with an empty database, run `docker compose down -v`.

## Running it for development

You need Node.js 20.19 or later (or 22.12+), plus Docker or a local MySQL 8 server. The Gmail import also needs Python 3.10 or later.

1. **Start the database only.** The schema loads automatically on first start.

   ```sh
   docker compose up -d db
   ```

   To use your own MySQL server instead, run `backend/database_schema.sql` on it and change the `DB_*` values in step 2.

2. **Configure the backend.**

   ```sh
   cd backend
   cp env.example .env
   ```

   Set `JWT_SECRET` in `.env` to a long random string. The server will not start without it. The other values already match the Docker database.

3. **Start the backend.** It runs on http://localhost:3000.

   ```sh
   npm install
   npm run dev        # restarts on changes; npm start runs it once
   ```

4. **Start the frontend.** In a second terminal, run the commands below, then open http://localhost:5173. Vite forwards `/api` requests to the backend.

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

On Windows, `START_ALL.bat` opens the backend, frontend and extractor in three windows. Start the database first.

### Gmail import (optional)

1. In Google Cloud, enable the Gmail API and create an OAuth client of type *Web application*.
2. Add `http://localhost:3000/api/gmail/callback` as an authorized redirect URI.
3. Put the client ID and secret in `backend/.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. With Docker, the extractor is already running. For development, start it on port 8000. It needs no configuration: the backend sends it each user's Gmail token with each request.

   ```sh
   cd email_extractor
   python -m venv venv
   venv\Scripts\activate          # macOS/Linux: source venv/bin/activate
   pip install -r requirements.txt   # includes the spaCy English model
   python -m uvicorn main:app --port 8000
   ```

5. On the dashboard, choose **Import bookings from Gmail**.

While the OAuth app is in testing mode, Google only lets the test users you list sign in.

### AI suggestions (optional)

Set `GEMINI_API_KEY` in `backend/.env`. The model defaults to `gemini-3.8-flash` and can be changed with `GEMINI_MODEL`. Google retires models often; see its [deprecations page](https://ai.google.dev/gemini-api/docs/deprecations). Without a key, the API answers 503 and the assistant panel shows an error.

## Security notes

- Passwords are hashed with bcrypt. Login and sign-up are rate-limited, and passwords must be at least 8 characters.
- Every trip route checks that the caller is an accepted member of that trip. Only an organizer can change roles. Only an organizer or admin can delete a trip.
- User search only matches an exact email address and returns the name and email.
- The Gmail OAuth `state` is a short-lived signed token, not the user's login token.
- Gmail access is read-only. Tokens are stored per user, in the database.
- Secrets are read from `backend/.env`, which git ignores.

This is a student project and has not been audited. Do not run it with real user data on a public server without a review.

## Tests

The backend tests start the API on port 3100 against the MySQL database and exercise sign-up, trip access, invitations, expenses, profiles and the Gmail connection. They create their own users, so the database does not have to be empty. Those users and their trips stay in the database afterwards; `docker compose down -v` clears everything.

```sh
docker compose up -d db
cd backend
npm test
```

The frontend has lint and a production build:

```sh
cd frontend
npm run lint
npm run build
```

`python email_extractor/test_filter.py` runs the booking extractor on two sample emails and prints the fields it finds.

GitHub Actions runs all of these on pushes to `main` and on pull requests, and checks that the Docker images build.

## Authors

- [prplkane](https://github.com/prplkane)
- Tate Taguchi ([ttaguchi17](https://github.com/ttaguchi17))
- Pranav ([pgoyal19-sm](https://github.com/pgoyal19-sm))
