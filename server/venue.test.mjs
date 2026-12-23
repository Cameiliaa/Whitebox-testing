import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scryptSync } from 'node:crypto';
import express from 'express';
import { createAdminAuth } from './admin-auth.mjs';
import { closeTournamentDatabase } from './tournaments.mjs';
import { createPublicVenueApi } from './venue-api.mjs';
import { createProductionApp } from './start.mjs';

function createApp(databasePath) {
  const app = express();
  const salt = 'c'.repeat(32);
  app.use('/api/admin', createAdminAuth({
    root: process.cwd(),
    databasePath,
    credentials: {
      ADMIN_USERNAME: 'venue-admin',
      ADMIN_PASSWORD_HASH: `${salt}:${scryptSync('test-password-123', salt, 64).toString('hex')}`
    },
    sendMail: async () => {}
  }));
  app.use('/api/venue', createPublicVenueApi({ databasePath }));
  return app;
}

test('venue configuration persists, is shared publicly, and booking slots come from SQLite', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'badminton-venue-'));
  const databasePath = join(folder, 'venue.sqlite');
  let server;
  let base;

  async function start() {
    server = createApp(databasePath).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  }
  async function stop() {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  async function login() {
    const response = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'venue-admin', password: 'test-password-123' })
    });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }

  try {
    await start();
    const initial = await fetch(`${base}/api/venue`).then(response => response.json());
    assert.equal(initial.courts.length, 3);
    assert.equal(initial.products.length, 3);
    assert.equal(initial.facilities.length, 4);
    assert.equal(initial.hours.length, 15);
    assert.equal(initial.dates.length, 7);

    const unauthenticated = await fetch(`${base}/api/admin/venue/courts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: initial.courts })
    });
    assert.equal(unauthenticated.status, 401);

    const cookie = await login();
    const courtUpdate = await fetch(`${base}/api/admin/venue/courts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ items: [{ ...initial.courts[0], name: 'Court Persisten' }] })
    });
    assert.equal(courtUpdate.status, 200);
    assert.equal((await courtUpdate.json()).courts[0].name, 'Court Persisten');

    const productUpdate = await fetch(`${base}/api/admin/venue/products`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ items: [{ ...initial.products[0], price: 25000 }] })
    });
    assert.equal(productUpdate.status, 200);

    const facilityUpdate = await fetch(`${base}/api/admin/venue/facilities`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ items: [{ ...initial.facilities[0], title: 'Fasilitas Persisten' }] })
    });
    assert.equal(facilityUpdate.status, 200);

    const hourUpdate = await fetch(`${base}/api/admin/venue/hours`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ items: ['09:00 - 10:00', '10:00 - 11:00'] })
    });
    assert.equal(hourUpdate.status, 200);

    const invalidUpdate = await fetch(`${base}/api/admin/venue/hours`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ items: ['09:00 - 10:00', '09:30 - 10:30'] })
    });
    assert.equal(invalidUpdate.status, 400);

    const invalidImage = await fetch(`${base}/api/admin/venue/products`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({
        items: [{ ...initial.products[0], image: '/images/pic" onerror="alert(1)' }]
      })
    });
    assert.equal(invalidImage.status, 400);

    const bookingPayload = {
      name: 'Pelanggan Tes', phone: '081234567890', email: 'tes@example.id',
      details: 'Court Persisten', courtSlots: [{
        courtId: 'court-1', courtName: 'Court Persisten', dateKey: initial.dates[0].key,
        dateLabel: initial.dates[0].label, time: '08:00 - 09:00', price: 70000
      }],
      addons: [], total: 70000, status: 'LUNAS', paymentMethod: 'Tunai'
    };
    for (const phone of ['08123456', '081234567890123', '08123456AB', '+6281234567890']) {
      const invalidBooking = await fetch(`${base}/api/admin/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ ...bookingPayload, phone })
      });
      assert.equal(invalidBooking.status, 400);
    }
    const booking = await fetch(`${base}/api/admin/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(bookingPayload)
    });
    assert.equal(booking.status, 201);

    await stop();
    closeTournamentDatabase(databasePath);
    await start();
    const persisted = await fetch(`${base}/api/venue`).then(response => response.json());
    assert.equal(persisted.courts.length, 1);
    assert.equal(persisted.courts[0].name, 'Court Persisten');
    assert.equal(persisted.products.length, 1);
    assert.equal(persisted.products[0].price, 25000);
    assert.equal(persisted.facilities.length, 1);
    assert.equal(persisted.facilities[0].title, 'Fasilitas Persisten');
    assert.deepEqual(persisted.hours, ['09:00 - 10:00', '10:00 - 11:00']);
    assert.equal(
      persisted.bookedSlots[persisted.dates[0].key]['court-1'].includes('08:00 - 09:00'),
      true
    );
  } finally {
    if (server?.listening) await stop();
    closeTournamentDatabase(databasePath);
    rmSync(folder, { recursive: true, force: true });
  }
});

test('production Express app serves the built site and venue API', async () => {
  const root = mkdtempSync(join(tmpdir(), 'badminton-production-'));
  const databasePath = join(root, 'data', 'venue.sqlite');
  mkdirSync(join(root, 'dist'), { recursive: true });
  writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html><title>Badminton Hub Test</title>');
  const app = createProductionApp({
    root,
    databasePath,
    env: { ADMIN_USERNAME: 'production-test' }
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(base);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Badminton Hub Test/);
    const venue = await fetch(`${base}/api/venue`);
    assert.equal(venue.status, 200);
    assert.equal((await venue.json()).courts.length, 3);
    const missingApi = await fetch(`${base}/api/not-found`);
    assert.equal(missingApi.status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    closeTournamentDatabase(databasePath);
    rmSync(root, { recursive: true, force: true });
  }
});
