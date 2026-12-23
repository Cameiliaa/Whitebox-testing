import express from 'express';
import { getTournamentDatabase } from './tournaments.mjs';

const COLLECTIONS = {
  courts: {
    table: 'venue_courts',
    select: 'id, name, type, spec, base_price AS basePrice, is_locked AS isLocked',
    columns: 'id, name, type, spec, base_price, is_locked, sort_order',
    values: item => [item.id, item.name, item.type, item.spec, item.basePrice, item.isLocked ? 1 : 0],
    map: row => ({ ...row, isLocked: !!row.isLocked })
  },
  products: {
    table: 'venue_products',
    select: 'id, name, price, unit, description AS desc, image',
    columns: 'id, name, price, unit, description, image, sort_order',
    values: item => [item.id, item.name, item.price, item.unit, item.desc, item.image],
    map: row => row
  },
  facilities: {
    table: 'venue_facilities',
    select: 'id, title, description AS desc, icon',
    columns: 'id, title, description, icon, sort_order',
    values: item => [item.id, item.title, item.desc, item.icon],
    map: row => row
  },
  hours: {
    table: 'venue_hours',
    select: 'slot',
    columns: 'slot, sort_order',
    values: item => [item],
    map: row => row.slot
  }
};

const MAX_COLLECTION_SIZES = { courts: 30, products: 100, facilities: 100, hours: 48 };
const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const SAFE_TEXT = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 1000 &&
  !/[<>"`]/.test(value);

function sendError(res, status, error) {
  return res.status(status).json({ error });
}

function readCollections(db) {
  return Object.fromEntries(Object.entries(COLLECTIONS).map(([name, config]) => {
    const rows = db.prepare(`SELECT ${config.select} FROM ${config.table} ORDER BY sort_order, rowid`).all();
    return [name, rows.map(config.map)];
  }));
}

function jakartaDate(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(now));
  return `${parts.find(part => part.type === 'year').value}-${parts.find(part => part.type === 'month').value}-${parts.find(part => part.type === 'day').value}`;
}

function scheduleDates(now) {
  const today = jakartaDate(now);
  return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    const key = date.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat('id-ID', {
      weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta'
    }).format(date);
    const short = new Intl.DateTimeFormat('id-ID', {
      weekday: 'short', day: '2-digit', month: 'short', timeZone: 'Asia/Jakarta'
    }).format(date).toUpperCase().replaceAll('.', '');
    return { key, label, short };
  });
}

function readBookedSlots(db, dates) {
  const keys = new Set(dates.map(date => date.key));
  const slots = {};
  const rows = db.prepare(`SELECT court_slots_json FROM court_bookings
    WHERE status NOT IN ('DITOLAK', 'Ditolak', 'DIBATALKAN')`).all();
  for (const row of rows) {
    for (const slot of JSON.parse(row.court_slots_json)) {
      if (!keys.has(slot.dateKey)) continue;
      slots[slot.dateKey] ??= {};
      slots[slot.dateKey][slot.courtId] ??= [];
      if (!slots[slot.dateKey][slot.courtId].includes(slot.time)) {
        slots[slot.dateKey][slot.courtId].push(slot.time);
      }
    }
  }
  return slots;
}

function payload(db, now) {
  const dates = scheduleDates(now());
  return { ...readCollections(db), dates, bookedSlots: readBookedSlots(db, dates) };
}

function validCollection(name, items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_COLLECTION_SIZES[name]) return false;
  if (name === 'hours') {
    const slots = new Set();
    const ranges = [];
    for (const slot of items) {
      if (typeof slot !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d - ([01]\d|2[0-3]):[0-5]\d$/.test(slot) || slots.has(slot)) return false;
      const [start, end] = slot.split(' - ').map(time => {
        const [hour, minute] = time.split(':').map(Number);
        return hour * 60 + minute;
      });
      if (start >= end) return false;
      slots.add(slot);
      ranges.push([start, end]);
    }
    ranges.sort(([startA], [startB]) => startA - startB);
    return ranges.every((range, index) => index === 0 || ranges[index - 1][1] <= range[0]);
  }
  const ids = new Set();
  for (const item of items) {
    if (!item || typeof item !== 'object' || !SAFE_ID.test(item.id ?? '') || ids.has(item.id)) return false;
    ids.add(item.id);
    if (name === 'courts' &&
      (!SAFE_TEXT(item.name) || !SAFE_TEXT(item.type) || !SAFE_TEXT(item.spec) ||
       !Number.isSafeInteger(item.basePrice) || item.basePrice < 0 || item.basePrice > 100000000 ||
       typeof item.isLocked !== 'boolean')) return false;
    if (name === 'products' &&
      (!SAFE_TEXT(item.name) || !SAFE_TEXT(item.unit) || !SAFE_TEXT(item.desc) ||
       !Number.isSafeInteger(item.price) || item.price < 0 || item.price > 100000000 ||
       typeof item.image !== 'string' || item.image.length > 2000 ||
       !( /^\/images\/[A-Za-z0-9._/-]+$/.test(item.image) && !item.image.split('/').includes('..') ||
         /^https:\/\/[^<>"'\s]+$/i.test(item.image)))) return false;
    if (name === 'facilities' &&
      (!SAFE_TEXT(item.title) || !SAFE_TEXT(item.desc) || typeof item.icon !== 'string' ||
       !/^[a-z0-9-]{1,40}$/i.test(item.icon))) return false;
  }
  return true;
}

function replaceCollection(db, name, items) {
  const config = COLLECTIONS[name];
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`DELETE FROM ${config.table}`).run();
    const placeholders = Array(config.values(items[0]).length + 1).fill('?').join(', ');
    const insert = db.prepare(`INSERT INTO ${config.table} (${config.columns}) VALUES (${placeholders})`);
    items.forEach((item, index) => insert.run(...config.values(item), index));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createPublicVenueApi({ root = process.cwd(), databasePath, now = Date.now } = {}) {
  const app = express();
  const db = getTournamentDatabase(root, databasePath);
  app.get('/', (req, res) => res.json(payload(db, now)));
  return app;
}

export function createAdminVenueApi({ root = process.cwd(), databasePath, isAdmin = () => false, now = Date.now } = {}) {
  const router = express.Router();
  const db = getTournamentDatabase(root, databasePath);
  const adminOnly = (req, res, next) => isAdmin(req)
    ? next()
    : sendError(res, 401, 'Silakan login admin terlebih dahulu.');

  router.get('/venue', adminOnly, (req, res) => res.json(payload(db, now)));
  router.put('/venue/:collection', adminOnly, express.json({ limit: '1mb' }), (req, res) => {
    const { collection } = req.params;
    if (!Object.hasOwn(COLLECTIONS, collection)) return sendError(res, 404, 'Jenis data venue tidak ditemukan.');
    const { items } = req.body ?? {};
    if (!validCollection(collection, items)) {
      return sendError(res, 400, 'Data tidak valid. Periksa kolom, jumlah item, dan pastikan minimal satu item tersisa.');
    }
    try {
      replaceCollection(db, collection, items);
      return res.json({ success: true, [collection]: readCollections(db)[collection] });
    } catch (error) {
      console.error(`Gagal menyimpan data venue ${collection}:`, error.message);
      return sendError(res, 500, 'Data tidak dapat disimpan. Silakan coba lagi.');
    }
  });
  return router;
}
