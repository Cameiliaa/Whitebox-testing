import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import express from 'express';
import { createAdminAuth } from './admin-auth.mjs';

test('admin login, protected panel, logout, expiry, throttling and origin protection', async () => {
  const salt = 'a'.repeat(32);
  let time = Date.now();
  const app = express();
  app.use('/api/admin', createAdminAuth({ credentials: {
    ADMIN_USERNAME: 'test-admin',
    ADMIN_PASSWORD_HASH: `${salt}:${scryptSync('test-password-123', salt, 64).toString('hex')}`
  }, now: () => time, databasePath: ':memory:' }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;
  const post = (path, body, cookie = '', extraHeaders = {}) => fetch(`${base}/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie, ...extraHeaders }, body: JSON.stringify(body)
  });
  try {
    assert.equal((await fetch(`${base}/panel`)).status, 401);
    assert.equal((await fetch(`${base}/panel`, { headers: { cookie: `bh_admin=${'a'.repeat(64)}` } })).status, 401);
    assert.equal((await post('login', { username: 'test-admin', password: 'wrong' })).status, 401);
    assert.equal((await post('login', { username: 'test-admin', password: 'test-password-123' }, '', { origin: 'https://other.example' })).status, 403);
    const login = await post('login', { username: 'test-admin', password: 'test-password-123' });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly; SameSite=Strict/);
    const cookie = setCookie.split(';')[0];
    assert.equal((await fetch(`${base}/session`, { headers: { cookie } }).then(r => r.json())).authenticated, true);
    const panel = await fetch(`${base}/panel`, { headers: { cookie } });
    assert.equal(panel.status, 200);
    assert.match(await panel.text(), /Admin Dashboard/);
    await post('logout', {}, cookie);
    assert.equal((await fetch(`${base}/panel`, { headers: { cookie } })).status, 401);
    const second = await post('login', { username: 'test-admin', password: 'test-password-123' });
    const secondCookie = second.headers.get('set-cookie').split(';')[0];
    time += 8 * 60 * 60 * 1000 + 1;
    assert.equal((await fetch(`${base}/panel`, { headers: { cookie: secondCookie } })).status, 401);
    for (let i = 0; i < 5; i++) assert.equal((await post('login', { username: 'test-admin', password: 'wrong' })).status, 401);
    assert.equal((await post('login', { username: 'test-admin', password: 'test-password-123' })).status, 429);
    time += 15 * 60 * 1000 + 1;
    assert.equal((await post('login', { username: 'test-admin', password: 'test-password-123' })).status, 200);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('missing credentials fail closed', async () => {
  const server = createAdminAuth({ credentials: {}, databasePath: ':memory:' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(response.status, 503);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('admin registration is managed by owner dashboard, sends notices, and admin removal revokes access', async () => {
  const salt = 'b'.repeat(32);
  let time = Date.now();
  const sent = [];
  const app = express();
  app.use('/api/admin', createAdminAuth({
    credentials: {
      ADMIN_USERNAME: 'primary-owner',
      ADMIN_PASSWORD_HASH: `${salt}:${scryptSync('owner-password-123', salt, 64).toString('hex')}`,
      OWNER_EMAIL: 'badmintonhub01@gmail.com',
      APP_PUBLIC_URL: 'http://192.168.50.27:3000'
    },
    now: () => time,
    databasePath: ':memory:',
    sendMail: async message => sent.push(message)
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;
  const post = (path, body, cookie = '') => fetch(`${base}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(body)
  });
  const registration = async (username, email) => post('register', {
    fullName: 'Admin Test',
    username,
    email,
    password: 'admin-password-123'
  });
  try {
    const ownerLogin = await post('login', {
      username: 'badmintonhub01@gmail.com',
      password: 'owner-password-123'
    });
    assert.equal(ownerLogin.status, 200);
    const ownerCookie = ownerLogin.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(`${base}/session`, { headers: { cookie: ownerCookie } }).then(response => response.json())).role, 'OWNER');

    const pending = await registration('approved-admin', 'approved@example.com');
    assert.equal(pending.status, 202);
    const pendingResult = await pending.json();
    assert.equal(pendingResult.applicantEmailSent, true);
    assert.equal(pendingResult.ownerEmailSent, true);
    assert.equal(sent[0].to, 'approved@example.com');
    assert.match(sent[0].subject, /pendaftaran.*diterima/i);
    assert.match(sent[0].text, /menunggu verifikasi owner/i);
    assert.equal(sent[1].to, 'badmintonhub01@gmail.com');
    assert.match(sent[1].text, /dashboard owner/i);
    assert.doesNotMatch(sent[1].text, /adminApproval|https?:\/\//);
    assert.equal((await post('login', { username: 'approved-admin', password: 'admin-password-123' })).status, 401);
    assert.equal((await fetch(`${base}/owner/requests`)).status, 401);

    const requestList = await fetch(`${base}/owner/requests`, { headers: { cookie: ownerCookie } });
    assert.equal(requestList.status, 200);
    const [{ id: approvedRequestId }] = (await requestList.json()).requests;
    const approved = await post(`owner/requests/${approvedRequestId}/decision`, { decision: 'approve' }, ownerCookie);
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).decision, 'approve');
    assert.equal(sent[2].to, 'approved@example.com');
    assert.match(sent[2].subject, /disetujui/i);
    const adminLogin = await post('login', { username: 'approved@example.com', password: 'admin-password-123' });
    assert.equal(adminLogin.status, 200);
    const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(`${base}/session`, { headers: { cookie: adminCookie } }).then(response => response.json())).role, 'ADMIN');
    assert.equal((await fetch(`${base}/owner/requests`, { headers: { cookie: adminCookie } })).status, 403);

    assert.equal((await registration('rejected-admin', 'rejected@example.com')).status, 202);
    const requestsAfterApprove = await fetch(`${base}/owner/requests`, { headers: { cookie: ownerCookie } });
    const [{ id: rejectedRequestId }] = (await requestsAfterApprove.json()).requests;
    const rejected = await post(`owner/requests/${rejectedRequestId}/decision`, { decision: 'reject' }, ownerCookie);
    assert.equal(rejected.status, 200);
    assert.equal((await rejected.json()).decision, 'reject');
    assert.equal(sent[5].to, 'rejected@example.com');
    assert.match(sent[5].subject, /ditolak/i);
    assert.equal((await post('login', { username: 'rejected-admin', password: 'admin-password-123' })).status, 401);

    const mailCountBeforeUnknownRequest = sent.length;
    const unknownReset = await post('password/forgot', { email: 'unknown@example.com' });
    const knownReset = await post('password/forgot', { email: 'approved@example.com' });
    assert.equal(unknownReset.status, 200);
    assert.equal(knownReset.status, 200);
    assert.deepEqual(await unknownReset.json(), await knownReset.json());
    assert.equal(sent.length, mailCountBeforeUnknownRequest + 1);
    assert.equal(sent.at(-1).to, 'approved@example.com');
    assert.match(sent.at(-1).subject, /reset password admin/i);
    const resetLink = new URL(sent.at(-1).text.match(/https?:\/\/\S+/)[0]);
    assert.equal(resetLink.origin, 'http://192.168.50.27:3000');
    assert.equal(resetLink.searchParams.get('resetAdminPassword')?.length, 64);
    const resetToken = resetLink.searchParams.get('resetAdminPassword');
    const reset = await post('password/reset', {
      token: resetToken,
      password: 'admin-password-new-456'
    });
    assert.equal(reset.status, 200);
    assert.match((await reset.json()).message, /berhasil diubah/i);
    assert.equal((await fetch(`${base}/panel`, { headers: { cookie: adminCookie } })).status, 401);
    assert.equal((await post('login', { username: 'approved-admin', password: 'admin-password-123' })).status, 401);
    const resetAdminLogin = await post('login', {
      username: 'approved-admin',
      password: 'admin-password-new-456'
    });
    assert.equal(resetAdminLogin.status, 200);
    const resetAdminCookie = resetAdminLogin.headers.get('set-cookie').split(';')[0];
    assert.equal((await post('password/reset', {
      token: resetToken,
      password: 'admin-password-reused-789'
    })).status, 400);

    const secondReset = await post('password/forgot', { email: 'approved@example.com' });
    assert.equal(secondReset.status, 200);
    const secondResetToken = new URL(sent.at(-1).text.match(/https?:\/\/\S+/)[0])
      .searchParams.get('resetAdminPassword');
    time += 15 * 60 * 1000 + 1;
    const expiredReset = await post('password/reset', {
      token: secondResetToken,
      password: 'admin-password-expired-789'
    });
    assert.equal(expiredReset.status, 400);

    const admins = await fetch(`${base}/owner/admins`, { headers: { cookie: ownerCookie } });
    const [{ id: adminId }] = (await admins.json()).admins;
    const deleted = await fetch(`${base}/owner/admins/${adminId}`, {
      method: 'DELETE',
      headers: { cookie: ownerCookie }
    });
    assert.equal(deleted.status, 200);
    assert.equal(sent.at(-1).to, 'approved@example.com');
    assert.equal((await fetch(`${base}/panel`, { headers: { cookie: adminCookie } })).status, 401);
    assert.equal((await fetch(`${base}/panel`, { headers: { cookie: resetAdminCookie } })).status, 401);
    assert.equal((await post('login', { username: 'approved-admin', password: 'admin-password-123' })).status, 401);
    assert.equal((await post('login', { username: 'approved-admin', password: 'admin-password-new-456' })).status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
