import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { createEmailSender, escapeEmailHtml } from './email.mjs';
import { createAdminTournamentApi, createPublicTournamentApi, getTournamentDatabase } from './tournaments.mjs';
import { createAdminBookingApi, createCustomerApi } from './customer-auth.mjs';
import { createAdminVenueApi, createPublicVenueApi } from './venue-api.mjs';

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function makePasswordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function passwordMatches(password, stored) {
  const [salt, digest] = stored.split(':');
  if (!/^[a-f0-9]{32}$/.test(salt ?? '') || !/^[a-f0-9]{128}$/.test(digest ?? '')) return false;
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(digest, 'hex'));
}

export function createAdminAuth({
  root = process.cwd(), credentials, now = Date.now, databasePath, sendMail, emailSender
} = {}) {
  const env = credentials ?? { ...dotenv.config({ path: resolve(root, '.env.local'), quiet: true }).parsed, ...process.env };
  const deliverEmail = emailSender ?? createEmailSender({ env, sendMail });
  const db = getTournamentDatabase(root, databasePath);
  const sessions = new Map();
  const attempts = new Map();
  const passwordResetAttempts = new Map();
  const ttl = 8 * 60 * 60 * 1000;
  const resetTtl = 15 * 60 * 1000;
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));
  app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET' && (req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host))) {
      return res.status(403).json({ error: 'Permintaan tidak diizinkan.' });
    }
    next();
  });
  function session(req) {
    const token = /(?:^|;\s*)bh_admin=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
    const current = sessions.get(token);
    if (!current || current.expiresAt <= now()) {
      sessions.delete(token);
      return null;
    }
    return { token, ...current };
  }
  function cookie(req, token, maxAge) {
    return `bh_admin=${token}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge}${req.socket.encrypted || env.ADMIN_COOKIE_SECURE === 'true' ? '; Secure' : ''}`;
  }
  app.get('/session', (req, res) => {
    const current = session(req);
    return res.json({
      authenticated: !!current,
      role: current?.role ?? null,
      fullName: current?.fullName ?? null,
      email: current?.email ?? null
    });
  });
  app.post('/register', async (req, res) => {
    const { fullName, username, email, password } = req.body ?? {};
    const normalizedName = typeof fullName === 'string' ? fullName.trim() : '';
    const normalizedUsername = typeof username === 'string' ? username.trim() : '';
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const ownerEmail = String(env.OWNER_EMAIL || 'badmintonhub01@gmail.com').trim().toLowerCase();
    if (normalizedName.length < 2 || normalizedName.length > 120 ||
      !/^[a-zA-Z0-9_.-]{3,64}$/.test(normalizedUsername) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254 ||
      typeof password !== 'string' || password.length < 12 || password.length > 256) {
      return res.status(400).json({ error: 'Isi nama, username, email valid, dan password 12–256 karakter.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      return res.status(503).json({ error: 'Email owner belum dikonfigurasi di server.' });
    }
    if (normalizedEmail === ownerEmail) {
      return res.status(409).json({ error: 'Email owner tidak dapat mendaftar sebagai admin biasa.' });
    }
    const key = req.socket.remoteAddress;
    for (const [ip, value] of attempts) if (value.until <= now()) attempts.delete(ip);
    const attempt = attempts.get(`register:${key}`) ?? { count: 0, until: now() + 15 * 60 * 1000 };
    if (attempt.count >= 5) return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' });
    attempt.count++;
    attempts.set(`register:${key}`, attempt);
    const configuredOwner = /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(env.ADMIN_PASSWORD_HASH ?? '') &&
      typeof env.ADMIN_USERNAME === 'string';
    if (!configuredOwner) return res.status(503).json({ error: 'Akun owner belum disiapkan. Jalankan npm run admin:setup di server.' });
    if (normalizedUsername.toLowerCase() === env.ADMIN_USERNAME.toLowerCase() ||
      db.prepare('SELECT id FROM admin_accounts WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE')
        .get(normalizedUsername, normalizedEmail) ||
      db.prepare(`SELECT id FROM admin_registration_requests WHERE status='pending'
        AND (username=? COLLATE NOCASE OR email=? COLLATE NOCASE)`).get(normalizedUsername, normalizedEmail)) {
      return res.status(409).json({ error: 'Username atau email sudah digunakan atau masih menunggu persetujuan.' });
    }
    const createdAt = new Date(now()).toISOString();
    const registration = db.prepare(`INSERT INTO admin_registration_requests (
      full_name, username, email, password_hash, approval_token_hash, approval_expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      normalizedName, normalizedUsername, normalizedEmail, makePasswordHash(password),
      hash(randomBytes(32).toString('hex')), Number.MAX_SAFE_INTEGER, createdAt
    );
    let applicantEmailSent = false;
    try {
      await deliverEmail({
        to: normalizedEmail,
        subject: 'Pendaftaran admin Badminton Hub diterima',
        text: `Halo ${normalizedName}, permintaan pendaftaran admin Badminton Hub Anda sudah kami terima dan sedang menunggu verifikasi owner. Anda akan menerima email lagi setelah permintaan disetujui atau ditolak. Akun belum dapat digunakan untuk login sebelum disetujui.`,
        html: `<div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5"><p>Halo ${escapeEmailHtml(normalizedName)},</p><p>Permintaan pendaftaran admin Badminton Hub Anda sudah kami terima dan sedang menunggu verifikasi owner.</p><p>Anda akan menerima email lagi setelah permintaan disetujui atau ditolak. Akun belum dapat digunakan untuk login sebelum disetujui.</p></div>`
      });
      applicantEmailSent = true;
    } catch (error) {
      console.error('Permintaan admin tersimpan, tetapi email konfirmasi ke pendaftar gagal dikirim:', error.message);
    }
    let ownerEmailSent = false;
    try {
      await deliverEmail({
        to: ownerEmail,
        subject: 'Persetujuan pendaftaran admin Badminton Hub',
        text: `Ada permintaan pendaftaran admin baru.\n\nNama: ${normalizedName}\nUsername: ${normalizedUsername}\nEmail: ${normalizedEmail}\n\nMasuk ke dashboard owner Badminton Hub untuk meninjau dan menyetujui atau menolak permintaan ini.`,
        html: `<div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5"><h2>Permintaan admin baru</h2><p>Owner Badminton Hub, ada permintaan pendaftaran admin:</p><ul><li>Nama: ${escapeEmailHtml(normalizedName)}</li><li>Username: ${escapeEmailHtml(normalizedUsername)}</li><li>Email: ${escapeEmailHtml(normalizedEmail)}</li></ul><p>Masuk ke dashboard owner Badminton Hub untuk meninjau dan menyetujui atau menolak permintaan ini.</p></div>`
      });
      ownerEmailSent = true;
    } catch (error) {
      console.error('Gagal mengirim permintaan persetujuan admin ke owner:', error.message);
    }
    return res.status(202).json({
      success: true,
      applicantEmailSent,
      ownerEmailSent,
      message: applicantEmailSent && ownerEmailSent
        ? 'Permintaan tersimpan. Email konfirmasi telah dikirim ke email Anda dan owner akan meninjaunya dari dashboard.'
        : applicantEmailSent
          ? 'Permintaan tersimpan dan email konfirmasi dikirim ke email Anda, tetapi notifikasi owner gagal dikirim. Hubungi owner agar permintaan ditinjau.'
          : ownerEmailSent
            ? 'Permintaan tersimpan dan owner telah diberi tahu, tetapi email konfirmasi ke Anda gagal dikirim. Periksa alamat email atau hubungi owner.'
            : 'Permintaan tersimpan, tetapi email konfirmasi dan notifikasi owner gagal dikirim. Hubungi owner untuk memastikan permintaan ditinjau.'
    });
  });
  app.post('/password/forgot', async (req, res) => {
    const generic = { success: true, message: 'Jika email terdaftar sebagai admin, tautan reset akan dikirim.' };
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const key = req.socket.remoteAddress ?? 'unknown';
    for (const [ip, attempt] of passwordResetAttempts) {
      if (attempt.until <= now()) passwordResetAttempts.delete(ip);
    }
    const attempt = passwordResetAttempts.get(key) ?? { count: 0, until: now() + 15 * 60 * 1000 };
    if (attempt.count >= 5) return res.json(generic);
    attempt.count++;
    passwordResetAttempts.set(key, attempt);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.json(generic);
    const account = db.prepare('SELECT id, full_name, email FROM admin_accounts WHERE email=? COLLATE NOCASE')
      .get(email);
    if (!account) return res.json(generic);

    const token = randomBytes(32).toString('hex');
    db.prepare('DELETE FROM admin_password_resets WHERE admin_id=?').run(account.id);
    db.prepare(`INSERT INTO admin_password_resets (token_hash, admin_id, expires_at, created_at)
      VALUES (?, ?, ?, ?)`).run(hash(token), account.id, now() + resetTtl, new Date(now()).toISOString());
    try {
      const publicUrl = new URL(env.APP_PUBLIC_URL || 'http://localhost:3000');
      const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(publicUrl.hostname);
      const octets = publicUrl.hostname.split('.').map(Number);
      const isPrivateIpv4 = octets.length === 4 &&
        octets.every(octet => Number.isInteger(octet) && octet >= 0 && octet <= 255) &&
        (octets[0] === 10 || octets[0] === 192 && octets[1] === 168 ||
          octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31);
      if (!['http:', 'https:'].includes(publicUrl.protocol) ||
        (publicUrl.protocol !== 'https:' &&
          (env.NODE_ENV === 'production' || !isLocalhost && !isPrivateIpv4))) {
        throw new Error('APP_PUBLIC_URL harus memakai HTTPS, kecuali localhost atau IP privat untuk pengujian lokal.');
      }
      const link = new URL('/', publicUrl);
      link.searchParams.set('resetAdminPassword', token);
      await deliverEmail({
        to: account.email,
        subject: 'Reset password admin Badminton Hub',
        text: `Halo ${account.full_name}, gunakan tautan berikut untuk mengatur ulang password admin Anda (berlaku 15 menit dan hanya dapat digunakan sekali): ${link.href}\n\nAbaikan email ini jika Anda tidak meminta reset password.`,
        html: `<div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5"><p>Halo ${escapeEmailHtml(account.full_name)},</p><p>Permintaan reset password admin Badminton Hub diterima.</p><p><a href="${link.href}">Atur ulang password</a></p><p>Tautan berlaku 15 menit dan hanya dapat digunakan sekali. Abaikan email ini jika Anda tidak meminta reset password.</p></div>`
      });
    } catch (error) {
      console.error('Gagal mengirim email reset password admin:', error.message);
      db.prepare('DELETE FROM admin_password_resets WHERE token_hash=?').run(hash(token));
    }
    return res.json(generic);
  });
  app.post('/password/reset', (req, res) => {
    const token = req.body?.token;
    const password = req.body?.password;
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
      typeof password !== 'string' || password.length < 12 || password.length > 256) {
      return res.status(400).json({ error: 'Tautan reset tidak valid atau password baru kurang dari 12 karakter.' });
    }
    db.exec('BEGIN IMMEDIATE');
    let account;
    try {
      account = db.prepare(`SELECT a.id FROM admin_password_resets r
        JOIN admin_accounts a ON a.id=r.admin_id WHERE r.token_hash=? AND r.expires_at>?`)
        .get(hash(token), now());
      if (!account) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'Tautan reset tidak valid atau sudah kedaluwarsa.' });
      }
      const deleted = db.prepare('DELETE FROM admin_password_resets WHERE token_hash=? AND expires_at>?')
        .run(hash(token), now());
      if (!deleted.changes) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'Tautan reset tidak valid atau sudah kedaluwarsa.' });
      }
      db.prepare('UPDATE admin_accounts SET password_hash=? WHERE id=?')
        .run(makePasswordHash(password), account.id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    for (const [sessionToken, current] of sessions) {
      if (current.accountId === account.id) sessions.delete(sessionToken);
    }
    return res.json({ success: true, message: 'Password berhasil diubah. Silakan login kembali.' });
  });
  function ownerOnly(req, res) {
    const current = session(req);
    if (!current) {
      res.status(401).json({ error: 'Silakan login kembali.' });
      return null;
    }
    if (current.role !== 'OWNER') {
      res.status(403).json({ error: 'Fitur ini hanya dapat digunakan oleh owner.' });
      return null;
    }
    return current;
  }
  app.get('/owner/requests', (req, res) => {
    if (!ownerOnly(req, res)) return;
    const requests = db.prepare(`SELECT id, full_name AS fullName, username, email, created_at AS createdAt
      FROM admin_registration_requests WHERE status='pending' ORDER BY created_at ASC`).all();
    return res.json({ requests });
  });
  app.get('/owner/admins', (req, res) => {
    if (!ownerOnly(req, res)) return;
    const admins = db.prepare(`SELECT id, full_name AS fullName, username, email, created_at AS createdAt
      FROM admin_accounts ORDER BY created_at DESC`).all();
    return res.json({ admins });
  });
  app.post('/owner/requests/:id/decision', async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const requestId = Number(req.params.id);
    const { decision } = req.body ?? {};
    if (!Number.isSafeInteger(requestId) || requestId < 1 || !['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ error: 'Permintaan atau keputusan tidak valid.' });
    }
    const request = db.prepare(`SELECT * FROM admin_registration_requests
      WHERE id=? AND status='pending'`).get(requestId);
    if (!request) return res.status(404).json({ error: 'Permintaan admin tidak ditemukan atau sudah diproses.' });
    const decidedAt = new Date(now()).toISOString();
    if (decision === 'approve') {
      if (db.prepare('SELECT id FROM admin_accounts WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE')
        .get(request.username, request.email)) {
        db.prepare(`UPDATE admin_registration_requests SET status='rejected', decided_at=?
          WHERE id=?`).run(decidedAt, request.id);
        return res.status(409).json({ error: 'Username atau email sudah dipakai akun admin lain.' });
      }
      const transaction = db.prepare(`UPDATE admin_registration_requests
        SET status='approved', decided_at=? WHERE id=? AND status='pending'`);
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(`INSERT INTO admin_accounts (full_name, username, email, password_hash, created_at)
          VALUES (?, ?, ?, ?, ?)`).run(request.full_name, request.username, request.email, request.password_hash, decidedAt);
        const updated = transaction.run(decidedAt, request.id);
        if (!updated.changes) throw new Error('Permintaan sudah diproses.');
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    } else {
      db.prepare(`UPDATE admin_registration_requests
        SET status='rejected', decided_at=? WHERE id=? AND status='pending'`)
        .run(decidedAt, request.id);
    }
    let emailSent = false;
    try {
      await deliverEmail({
        to: request.email,
        subject: decision === 'approve' ? 'Akun admin Badminton Hub disetujui' : 'Permintaan admin Badminton Hub ditolak',
        text: decision === 'approve'
          ? `Halo ${request.full_name}, akun admin Badminton Hub Anda telah disetujui. Anda sekarang dapat login menggunakan username atau email dan password yang didaftarkan.`
          : `Halo ${request.full_name}, permintaan pendaftaran admin Badminton Hub Anda tidak disetujui.`,
        html: `<div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5"><p>Halo ${escapeEmailHtml(request.full_name)},</p><p>${decision === 'approve'
          ? 'Akun admin Badminton Hub Anda telah disetujui. Anda sekarang dapat login menggunakan username atau email dan password yang didaftarkan.'
          : 'Permintaan pendaftaran admin Badminton Hub Anda tidak disetujui.'}</p></div>`
      });
      emailSent = true;
    } catch (error) {
      console.error('Keputusan admin tersimpan, tetapi email hasil persetujuan gagal dikirim:', error.message);
    }
    return res.json({
      success: true,
      decision,
      emailSent,
      message: decision === 'approve' ? 'Admin baru berhasil disetujui.' : 'Permintaan admin berhasil ditolak.'
    });
  });
  app.delete('/owner/admins/:id', async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const adminId = Number(req.params.id);
    if (!Number.isSafeInteger(adminId) || adminId < 1) {
      return res.status(400).json({ error: 'Akun admin tidak valid.' });
    }
    const account = db.prepare('SELECT id, full_name, username, email FROM admin_accounts WHERE id=?').get(adminId);
    if (!account) return res.status(404).json({ error: 'Akun admin tidak ditemukan.' });
    db.prepare('DELETE FROM admin_accounts WHERE id=?').run(adminId);
    for (const [token, current] of sessions) {
      if (current.accountId === adminId) sessions.delete(token);
    }
    let emailSent = false;
    try {
      await deliverEmail({
        to: account.email,
        subject: 'Akses admin Badminton Hub dinonaktifkan',
        text: `Halo ${account.full_name}, akses admin Badminton Hub Anda telah dihapus oleh owner. Jika Anda merasa ini keliru, silakan hubungi owner.`,
        html: `<div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5"><p>Halo ${escapeEmailHtml(account.full_name)},</p><p>Akses admin Badminton Hub Anda telah dihapus oleh owner.</p><p>Jika Anda merasa ini keliru, silakan hubungi owner.</p></div>`
      });
      emailSent = true;
    } catch (error) {
      console.error('Akun admin dihapus, tetapi email pemberitahuan gagal dikirim:', error.message);
    }
    return res.json({ success: true, emailSent, message: `Akses admin ${account.username} berhasil dihapus.` });
  });
  app.use(createAdminVenueApi({ root, databasePath, isAdmin: req => !!session(req) }));
  app.post('/login', (req, res) => {
    const configured = /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(env.ADMIN_PASSWORD_HASH ?? '') && env.ADMIN_USERNAME;
    if (!configured) return res.status(503).json({ error: 'Akun owner belum disiapkan. Jalankan npm run admin:setup di terminal server.' });
    const key = req.socket.remoteAddress;
    for (const [ip, value] of attempts) if (value.until <= now()) attempts.delete(ip);
    const attempt = attempts.get(key) ?? { count: 0, until: now() + 15 * 60 * 1000 };
    if (attempt.count >= 5) return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' });
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 256) return res.status(400).json({ error: 'Isi username/email dan password dengan benar.' });
    const account = db.prepare('SELECT * FROM admin_accounts WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE')
      .get(username.trim(), username.trim().toLowerCase());
    const ownerIdentifier = username.trim().toLowerCase();
    const ownerLogin = (ownerIdentifier === env.ADMIN_USERNAME.toLowerCase() ||
      ownerIdentifier === String(env.OWNER_EMAIL || 'badmintonhub01@gmail.com').trim().toLowerCase()) &&
      passwordMatches(password, env.ADMIN_PASSWORD_HASH);
    const registeredAdminLogin = !!account && passwordMatches(password, account.password_hash);
    if (!ownerLogin && !registeredAdminLogin) {
      attempt.count++;
      attempts.set(key, attempt);
      return res.status(401).json({ error: 'Username atau password salah.' });
    }
    attempts.delete(key);
    for (const [token, current] of sessions) if (current.expiresAt <= now()) sessions.delete(token);
    sessions.delete(session(req)?.token);
    const token = randomBytes(32).toString('hex');
    sessions.set(token, {
      expiresAt: now() + ttl,
      role: ownerLogin ? 'OWNER' : 'ADMIN',
      accountId: ownerLogin ? null : account.id,
      fullName: ownerLogin ? 'Owner Badminton Hub' : account.full_name,
      email: ownerLogin ? String(env.OWNER_EMAIL || 'badmintonhub01@gmail.com').toLowerCase() : account.email
    });
    res.setHeader('Set-Cookie', cookie(req, token, ttl / 1000));
    res.json({ authenticated: true });
  });
  app.get('/panel', (req, res) => {
    if (!session(req)) return res.status(401).json({ error: 'Silakan login kembali.' });
    res.type('html').send(readFileSync(resolve(root, 'server/admin-panel.html'), 'utf8'));
  });
  app.use(createAdminTournamentApi({ root, databasePath, isAdmin: req => !!session(req), deliverEmail }));
  app.use(createAdminBookingApi({ root, databasePath, isAdmin: req => !!session(req), deliverEmail }));
  app.post('/logout', (req, res) => {
    sessions.delete(session(req)?.token);
    res.setHeader('Set-Cookie', cookie(req, '', 0));
    res.json({ authenticated: false });
  });
  app.use((err, req, res, next) => {
    console.error('Admin API request failed:', err.message);
    return res.status(err.status === 413 ? 413 : 400).json({
      error: err.status === 413 ? 'Ukuran permintaan terlalu besar.' : 'Permintaan tidak valid.'
    });
  });
  return app;
}

export function adminAuthPlugin() {
  let root = process.cwd();
  function configure(server) {
    const env = { ...dotenv.config({ path: resolve(root, '.env.local'), quiet: true }).parsed, ...process.env };
    const deliverEmail = createEmailSender({ env });
    server.middlewares.use((req, res, next) => {
      let pathname;
      try { pathname = decodeURIComponent((req.url ?? '/').split('?')[0]).replaceAll('\\', '/'); }
      catch { res.statusCode = 400; return res.end(); }
      if (/(?:^|\/)(?:server|scripts|\.git)(?:\/|$)|(?:^|\/)\.env(?:[./]|$)/i.test(pathname)) {
        res.statusCode = 403;
        return res.end('Forbidden');
      }
      next();
    });
    server.middlewares.use('/api/admin', createAdminAuth({ root, credentials: env, emailSender: deliverEmail }));
    const customerApi = createCustomerApi({ root, env, deliverEmail });
    server.middlewares.use('/api/account', customerApi);
    server.middlewares.use('/api/tournaments', createPublicTournamentApi({
      root, getUser: customerApi.getUser, deliverEmail
    }));
    server.middlewares.use('/api/venue', createPublicVenueApi({ root }));
  }
  return {
    name: 'admin-auth',
    configResolved(config) { root = config.root; },
    configureServer: configure,
    configurePreviewServer: configure
  };
}
