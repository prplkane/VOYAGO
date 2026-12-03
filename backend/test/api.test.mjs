// End-to-end API tests. They start server.js on a spare port against a real MySQL database
// (docker compose up -d db) and create their own users, so they can run against a database
// that already holds data. Run with: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const backendDir = fileURLToPath(new URL('..', import.meta.url));
const PORT = process.env.TEST_PORT || '3100';
const BASE = `http://127.0.0.1:${PORT}`;
const run = Date.now().toString(36);
const db = {
  host: process.env.DB_HOST || '127.0.0.1',
  user: process.env.DB_USER || 'voyago',
  password: process.env.DB_PASSWORD || 'voyago',
  database: process.env.DB_NAME || 'voyago',
};

let server;
let serverLog = '';

before(async () => {
  try {
    const conn = await mysql.createConnection(db);
    await conn.end();
  } catch (err) {
    throw new Error(`Cannot reach MySQL at ${db.host} (${err.code}). Start it with: docker compose up -d db`);
  }

  // Values set here win over backend/.env, so a developer's own keys are never used.
  server = spawn(process.execPath, ['server.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      PORT,
      NODE_ENV: 'test',
      // West of UTC, so a date that shifts by a day fails here as it would for users.
      TZ: 'America/Phoenix',
      JWT_SECRET: randomBytes(32).toString('hex'),
      DB_HOST: db.host, DB_USER: db.user, DB_PASSWORD: db.password, DB_NAME: db.database,
      GEOCODING_DISABLED: '1',
      GEMINI_API_KEY: '',
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      GOOGLE_REDIRECT_URI: `${BASE}/api/gmail/callback`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', d => { serverLog += d; });
  server.stderr.on('data', d => { serverLog += d; });

  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`server.js did not start on port ${PORT}:\n${serverLog}`);
});

after(() => server?.kill());

async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function account(name) {
  const email = `${name}-${run}@example.test`;
  const password = `pw-${run}-${name}`;
  const created = await call('POST', '/api/auth/create-account', { body: { email, password } });
  assert.equal(created.status, 201, `create ${name}: ${JSON.stringify(created.data)}`);
  const login = await call('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(login.status, 200, `log in ${name}`);
  return { email, token: login.data.token, id: login.data.user.user_id };
}

// Shared state: the tests below run in order and build on each other.
let owner, friend, outsider, tripId, invitationId, later;

test('accounts can be created and logged in to', async () => {
  owner = await account('owner');
  friend = await account('friend');
  outsider = await account('outsider');
});

test('passwords shorter than 8 characters are refused', async () => {
  const r = await call('POST', '/api/auth/create-account', { body: { email: `short-${run}@example.test`, password: 'short' } });
  assert.equal(r.status, 400);
});

test('logged-out requests are refused', async () => {
  assert.equal((await call('GET', '/api/users?query=x')).status, 401);
  assert.equal((await call('GET', '/api/me')).status, 401);
  assert.equal((await call('GET', '/api/trips')).status, 401);
  assert.equal((await call('POST', '/api/ai/ask', { body: { tripLocation: 'Rome', userQuery: 'food' } })).status, 401);
  assert.equal((await call('GET', '/api/me', { token: 'garbage' })).status, 401);
});

test('notifications cannot be created through the API', async () => {
  const r = await call('POST', '/api/notifications', { body: { recipient_user_id: 1, type: 'x' } });
  assert.ok([401, 404].includes(r.status), String(r.status));
});

test('user search matches one exact email and returns no secrets', async () => {
  const lookup = await call('GET', `/api/users?query=${encodeURIComponent(friend.email)}`, { token: owner.token });
  assert.equal(lookup.status, 200);
  assert.equal(lookup.data.length, 1);
  assert.deepEqual(Object.keys(lookup.data[0]).sort(), ['email', 'id', 'name']);
  const listing = await call('GET', '/api/users', { token: owner.token });
  assert.deepEqual(listing.data, []);
});

test('trip dates come back exactly as saved', async () => {
  const trip = await call('POST', '/api/trips', {
    token: owner.token,
    body: { name: 'Test trip', location_input: 'Lisbon', start_date: '2027-03-12', end_date: '2027-03-15' },
  });
  assert.equal(trip.status, 201, JSON.stringify(trip.data));
  tripId = trip.data.trip_id;
  const got = await call('GET', `/api/trips/${tripId}`, { token: owner.token });
  assert.equal(got.status, 200);
  assert.equal(got.data.start_date, '2027-03-12');
  assert.equal(got.data.end_date, '2027-03-15');
});

test('a non-member cannot read or change a trip', async () => {
  const cases = [
    ['GET', `/api/trips/${tripId}/members`],
    ['GET', `/api/trips/${tripId}/events`],
    ['GET', `/api/trips/${tripId}/budget`],
    ['POST', `/api/trips/${tripId}/budget`, { description: 'x', amount: 5, date: '2026-01-01', paidBy: outsider.id }],
    ['POST', `/api/trips/${tripId}/invitations`, { invited_user_ids: [outsider.id] }],
    ['POST', `/api/trips/${tripId}/events`, { title: 'x' }],
    ['POST', `/api/trips/${tripId}/members/${outsider.id}/accept`],
  ];
  for (const [method, path, body] of cases) {
    const r = await call(method, path, { token: outsider.token, body });
    assert.equal(r.status, 403, `${method} ${path}`);
  }
  const renamed = await call('PATCH', `/api/trips/${tripId}`, { token: outsider.token, body: { name: 'hijacked' } });
  assert.equal(renamed.status, 404);
});

test('an invited user gets a notification but no access until accepting', async () => {
  const invite = await call('POST', `/api/trips/${tripId}/invitations`, {
    token: owner.token, body: { invited_user_ids: [friend.id], role: 'member' },
  });
  assert.equal(invite.status, 200);
  assert.equal(invite.data.created_invitations.length, 1);

  assert.equal((await call('GET', `/api/trips/${tripId}/events`, { token: friend.token })).status, 403);
  const notes = await call('GET', '/api/notifications', { token: friend.token });
  assert.ok(notes.data.some(n => n.type === 'trip_invite'));
  assert.ok(notes.data.every(n => !('raw' in n)));

  assert.equal((await call('POST', `/api/trips/${tripId}/members/${friend.id}/accept`, { token: friend.token })).status, 200);
  const members = await call('GET', `/api/trips/${tripId}/members`, { token: friend.token });
  assert.equal(members.status, 200);
  assert.equal(members.data.filter(m => m.status === 'accepted').length, 2);
  const keys = new Set(members.data.flatMap(m => Object.keys(m)));
  assert.ok(!keys.has('password') && !keys.has('gmail_tokens'), [...keys].join(','));
});

test('a plain member cannot invite someone as organizer', async () => {
  const r = await call('POST', `/api/trips/${tripId}/invitations`, {
    token: friend.token, body: { invited_user_ids: [outsider.id], role: 'organizer' },
  });
  assert.equal(r.status, 200);
  const members = await call('GET', `/api/trips/${tripId}/members`, { token: owner.token });
  assert.equal(members.data.find(m => m.user_id === outsider.id)?.role, 'member');
});

test('expenses: the payer must be a member, and splits are saved', async () => {
  const badPayer = await call('POST', `/api/trips/${tripId}/budget`, {
    token: friend.token, body: { description: 'Dinner', amount: 40, date: '2026-01-02', paidBy: outsider.id },
  });
  assert.equal(badPayer.status, 400);
  const expense = await call('POST', `/api/trips/${tripId}/budget`, {
    token: friend.token,
    body: {
      description: 'Dinner', amount: 40, date: '2026-01-02', paidBy: friend.id,
      splits: [{ personId: owner.id, amount: 20 }, { personId: friend.id, amount: 20 }],
    },
  });
  assert.equal(expense.status, 201);
  const budget = await call('GET', `/api/trips/${tripId}/budget`, { token: owner.token });
  assert.equal(budget.data.expenses.length, 1);
});

test('an email invitation can only be accepted by that address, once', async () => {
  const laterEmail = `later-${run}@example.test`;
  const invite = await call('POST', `/api/trips/${tripId}/invitations`, {
    token: owner.token, body: { invited_emails: [laterEmail] },
  });
  assert.equal(invite.status, 200);
  invitationId = invite.data.created_invitations[0].invitation_id;
  assert.ok(invitationId);

  const stolen = await call('POST', `/api/invitations/${invitationId}/respond`, { token: outsider.token, body: { action: 'accept' } });
  assert.equal(stolen.status, 403);

  const password = `pw-${run}-later`;
  await call('POST', '/api/auth/create-account', { body: { email: laterEmail, password } });
  const login = await call('POST', '/api/auth/login', { body: { email: laterEmail, password } });
  later = { token: login.data.token };

  const notes = await call('GET', '/api/notifications', { token: later.token });
  const note = notes.data.find(n => n.type === 'trip_invite');
  assert.ok(note, 'signing up turns the email invitation into a notification');
  assert.equal((await call('POST', `/api/notifications/${note.id}/respond`, { token: later.token, body: { action: 'accept' } })).status, 200);
  assert.equal((await call('POST', `/api/invitations/${invitationId}/respond`, { token: later.token, body: { action: 'decline' } })).status, 409);
  assert.equal((await call('GET', `/api/trips/${tripId}/events`, { token: later.token })).status, 200);
});

test('profiles save per user and the email cannot be changed', async () => {
  const saved = await call('PUT', '/api/me', { token: friend.token, body: { name: 'Friend', location: 'Porto', bio: 'Hi', email: 'x@y.z' } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.name, 'Friend');
  assert.equal(saved.data.email, friend.email);
  assert.equal((await call('GET', '/api/me', { token: owner.token })).data.name, '');
});

test('only an organizer or admin can delete a trip', async () => {
  assert.equal((await call('DELETE', `/api/trips/${tripId}`, { token: friend.token })).status, 403);
});

test('the AI endpoint answers 503 without a key', async () => {
  const r = await call('POST', '/api/ai/ask', { token: owner.token, body: { tripLocation: 'Rome', userQuery: 'food' } });
  assert.equal(r.status, 503);
});

test('Gmail connect uses a read-only scope and its own state token', async () => {
  const connect = await call('GET', '/api/gmail/connect', { token: owner.token });
  assert.equal(connect.status, 200);
  const url = new URL(connect.data.url);
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/gmail.readonly');
  const state = url.searchParams.get('state');
  assert.ok(state && state !== owner.token);
  assert.equal((await call('GET', '/api/me', { token: state })).status, 401, 'the state is not a login token');
});
