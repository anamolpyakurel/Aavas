'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const seed = require('./seed-data');

const DB = { host: process.env.DB_HOST || 'localhost', port: +(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'Anamol', password: process.env.DB_PASSWORD || '' };
let pool;
const AREAS = ['Lalitpur', 'Patan', 'Baneshwor', 'Thamel', 'Kirtipur', 'Chabahil'];
const TYPES = ['Hostel', 'Flat', 'Private Room', 'Shared Room'];
const uid = (p) => p + '_' + crypto.randomBytes(5).toString('hex');
const pad = (n) => String(n).padStart(2, '0');
const nowStr = () => { const d = new Date(); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()); };
const iso = (s) => (s ? String(s).replace(' ', 'T') + 'Z' : null);
const q = async (sql, params) => (await pool.query(sql, params))[0];
const str = (v, max) => (typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => new HttpError(400, msg);

/* ---------- database setup ---------- */
async function initDatabase() {
  const conn = await mysql.createConnection({ ...DB, multipleStatements: true });
  await conn.query(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
  await conn.end();
  pool = mysql.createPool({ ...DB, database: 'aavas', waitForConnections: true, connectionLimit: 10, dateStrings: true, decimalNumbers: true, charset: 'utf8mb4' });
  const [{ n }] = await q('SELECT COUNT(*) AS n FROM users');
  if (n === 0) await seedDatabase();
}
async function seedDatabase() {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    for (const u of seed.users) await c.query('INSERT INTO users (id,name,username,email,phone,password_hash,role,created_at) VALUES (?,?,?,?,?,?,?,?)', [u.id, u.name, u.username, u.email, u.phone, bcrypt.hashSync(u.password, 10), u.role, u.joined]);
    for (const l of seed.listings) await c.query('INSERT INTO listings (id,owner_id,title,area,type,price,beds,specs,landmark,rules,amenities,rating,reviews,verified,hue,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [l.id, l.ownerId, l.title, l.area, l.type, l.price, l.beds, l.specs, l.landmark, l.rules, JSON.stringify(l.amenities), l.rating, l.reviews, l.verified ? 1 : 0, l.hue, l.createdAt]);
    for (const b of seed.bookings) await c.query('INSERT INTO bookings (id,listing_id,user_id,landlord_id,amount,status,created_at) VALUES (?,?,?,?,?,?,?)', [b.id, b.listingId, b.userId, b.landlordId, b.amount, b.status, seed.now()]);
    for (const v of seed.visits) await c.query('INSERT INTO visits (id,listing_id,user_id,visit_date,visit_time,created_at) VALUES (?,?,?,?,?,?)', [v.id, v.listingId, v.userId, v.date, v.time, seed.now()]);
    for (const r of seed.requests) await c.query('INSERT INTO landlord_requests (id,name,phone,email,area,property_name,message,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)', [r.id, r.name, r.phone, r.email, r.area, r.property, r.message, 'pending', seed.now()]);
    await c.commit();
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}

/* ---------- app ---------- */
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' }); next(); });
app.use(express.static(path.join(__dirname, '..', 'public')));

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const loadUser = wrap(async (req, res, next) => {
  req.user = null;
  const sid = req.cookies && req.cookies.sid;
  if (sid && /^[a-f0-9]{48}$/.test(sid)) {
    const r = await q('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?', [sid]);
    if (r.length) req.user = r[0];
  }
  next();
});
app.use('/api', loadUser);
const need = (...roles) => (req, res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in first.'));
  if (roles.length && roles.indexOf(req.user.role) < 0) return next(new HttpError(403, 'Your account cannot do that.'));
  next();
};

/* simple brute-force guard for sign in */
const fails = new Map();
const limited = (ip) => { const f = fails.get(ip); return f && f.n >= 10 && Date.now() - f.t < 15 * 60000; };
const noteFail = (ip) => { const f = fails.get(ip); if (!f || Date.now() - f.t > 15 * 60000) fails.set(ip, { n: 1, t: Date.now() }); else f.n++; };

async function startSession(res, userId) {
  const sid = crypto.randomBytes(24).toString('hex');
  await q('INSERT INTO sessions (id,user_id,created_at) VALUES (?,?,?)', [sid, userId, nowStr()]);
  res.cookie('sid', sid, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 86400000, secure: process.env.COOKIE_SECURE === '1' });
}

app.post('/api/login', wrap(async (req, res) => {
  if (limited(req.ip)) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
  const id = str(req.body.identifier, 120), pw = typeof req.body.password === 'string' ? req.body.password : '';
  const r = id ? await q('SELECT * FROM users WHERE LOWER(username)=? OR LOWER(email)=? OR phone=?', [id.toLowerCase(), id.toLowerCase(), id]) : [];
  if (!r.length || !bcrypt.compareSync(pw, r[0].password_hash)) { noteFail(req.ip); throw new HttpError(401, 'Those details do not match.'); }
  fails.delete(req.ip);
  await startSession(res, r[0].id);
  res.json({ ok: true });
}));
app.post('/api/logout', wrap(async (req, res) => {
  if (req.cookies.sid) await q('DELETE FROM sessions WHERE id=?', [req.cookies.sid]);
  res.clearCookie('sid'); res.json({ ok: true });
}));
app.post('/api/signup', wrap(async (req, res) => {
  const b = req.body, name = str(b.name, 80), email = str(b.email, 120), un = str(b.username, 20), phone = String(b.phone || ''), pw = typeof b.password === 'string' ? b.password : '';
  if (!name || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Please enter your name and a valid email.');
  if (!un || !/^[A-Za-z0-9_.\-]{3,20}$/.test(un)) throw bad('Username must be 3 to 20 letters, numbers, dots, dashes or underscores.');
  if (!/^\d{10}$/.test(phone)) throw bad('Mobile number must be 10 digits.');
  if (pw.length < 6 || pw.length > 72) throw bad('Password must be 6 to 72 characters.');
  const dup = await q('SELECT email, username, phone FROM users WHERE LOWER(email)=? OR LOWER(username)=? OR phone=?', [email.toLowerCase(), un.toLowerCase(), phone]);
  if (dup.length) {
    const d = dup[0];
    throw new HttpError(409, d.username.toLowerCase() === un.toLowerCase() ? 'That username is taken. Please pick another one.' : d.email.toLowerCase() === email.toLowerCase() ? 'That email is already registered. Try signing in instead.' : 'That mobile number is already registered.');
  }
  const id = uid('u');
  await q('INSERT INTO users (id,name,username,email,phone,password_hash,role,created_at) VALUES (?,?,?,?,?,?,?,?)', [id, name, un.toLowerCase(), email.toLowerCase(), phone, bcrypt.hashSync(pw, 10), 'user', nowStr()]);
  await startSession(res, id);
  res.json({ ok: true });
}));

/* everything the current visitor is allowed to see, in one go */
app.get('/api/bootstrap', wrap(async (req, res) => {
  const me = req.user, admin = me && me.role === 'admin';
  const listings = (await q('SELECT * FROM listings ORDER BY created_at DESC, id')).map((l) => ({ id: l.id, ownerId: l.owner_id, title: l.title, area: l.area, type: l.type, price: l.price, beds: l.beds, specs: l.specs, landmark: l.landmark, rules: l.rules, amenities: typeof l.amenities === 'string' ? JSON.parse(l.amenities) : l.amenities, rating: l.rating, reviews: l.reviews, verified: !!l.verified, hue: l.hue, createdAt: iso(l.created_at) }));
  let bRows = [], vRows = [], requests = [], saved = {};
  if (admin) { bRows = await q('SELECT * FROM bookings ORDER BY created_at DESC'); vRows = await q('SELECT * FROM visits ORDER BY created_at DESC'); requests = await q('SELECT * FROM landlord_requests ORDER BY created_at DESC'); }
  else if (me && me.role === 'landlord') bRows = await q('SELECT * FROM bookings WHERE landlord_id=? ORDER BY created_at DESC', [me.id]);
  else if (me) { bRows = await q('SELECT * FROM bookings WHERE user_id=? ORDER BY created_at DESC', [me.id]); vRows = await q('SELECT * FROM visits WHERE user_id=? ORDER BY created_at DESC', [me.id]); }
  if (me) saved[me.id] = (await q('SELECT listing_id FROM saved_listings WHERE user_id=?', [me.id])).map((r) => r.listing_id);
  const bookings = bRows.map((b) => ({ id: b.id, listingId: b.listing_id, userId: b.user_id, landlordId: b.landlord_id, amount: b.amount, status: b.status, createdAt: iso(b.created_at) }));
  const visits = vRows.map((v) => ({ id: v.id, listingId: v.listing_id, userId: v.user_id, date: v.visit_date, time: v.visit_time, createdAt: iso(v.created_at) }));
  let uRows;
  if (admin) uRows = await q('SELECT id,name,username,email,phone,role,created_at FROM users ORDER BY created_at, id');
  else {
    const ids = new Set(listings.map((l) => l.ownerId)); if (me) ids.add(me.id);
    bookings.forEach((b) => { ids.add(b.userId); ids.add(b.landlordId); });
    ids.delete(null);
    uRows = ids.size ? await q('SELECT id,name,username,email,phone,role,created_at FROM users WHERE id IN (?)', [[...ids]]) : [];
  }
  const users = uRows.map((u) => (admin || (me && u.id === me.id)
    ? { id: u.id, name: u.name, username: u.username, email: u.email, phone: u.phone, role: u.role, joined: iso(u.created_at) }
    : { id: u.id, name: u.name, role: u.role }));
  res.json({ me: me ? { id: me.id } : null, users, listings, bookings, visits, requests: requests.map((r) => ({ id: r.id, name: r.name, phone: r.phone, email: r.email, area: r.area, property: r.property_name, message: r.message, status: r.status, createdAt: iso(r.created_at) })), saved });
}));

/* saved places */
app.post('/api/saved/toggle', need(), wrap(async (req, res) => {
  const lid = str(req.body.listingId, 32);
  const l = lid && await q('SELECT id FROM listings WHERE id=?', [lid]);
  if (!l || !l.length) throw new HttpError(404, 'That place no longer exists.');
  const del = await q('DELETE FROM saved_listings WHERE user_id=? AND listing_id=?', [req.user.id, lid]);
  if (!del.affectedRows) await q('INSERT INTO saved_listings (user_id,listing_id) VALUES (?,?)', [req.user.id, lid]);
  res.json({ ok: true });
}));
app.post('/api/saved/clear', need(), wrap(async (req, res) => { await q('DELETE FROM saved_listings WHERE user_id=?', [req.user.id]); res.json({ ok: true }); }));

/* listings */
app.post('/api/listings', need('landlord'), wrap(async (req, res) => {
  const b = req.body, title = str(b.title, 120), specs = str(b.specs, 200), landmark = str(b.landmark, 200), rules = str(b.rules, 200);
  const price = parseInt(b.price, 10), beds = parseInt(b.beds, 10);
  const amen = Array.isArray(b.amenities) ? b.amenities.map((a) => str(a, 40)).filter(Boolean).slice(0, 12) : [];
  if (!title || !specs || !landmark || !rules) throw bad('Please fill in every field.');
  if (AREAS.indexOf(b.area) < 0 || TYPES.indexOf(b.type) < 0) throw bad('Pick a valid neighborhood and property type.');
  if (!(price >= 1000 && price <= 200000) || !(beds >= 1 && beds <= 100)) throw bad('Check the rent and number of beds.');
  const id = /^l_[a-z0-9]{3,20}$/.test(b.id || '') ? b.id : uid('l'), hue = Math.min(359, Math.max(0, parseInt(b.hue, 10) || 180));
  await q('INSERT INTO listings (id,owner_id,title,area,type,price,beds,specs,landmark,rules,amenities,rating,reviews,verified,hue,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,0,0,?,?)', [id, req.user.id, title, b.area, b.type, price, beds, specs, landmark, rules, JSON.stringify(amen), hue, nowStr()]);
  res.json({ ok: true });
}));
async function ownListing(req, id) {
  const r = await q('SELECT * FROM listings WHERE id=?', [id]);
  if (!r.length) throw new HttpError(404, 'That place no longer exists.');
  if (r[0].owner_id !== req.user.id && req.user.role !== 'admin') throw new HttpError(403, 'That is not your listing.');
  return r[0];
}
app.delete('/api/listings/:id', need('landlord', 'admin'), wrap(async (req, res) => { await ownListing(req, req.params.id); await q('DELETE FROM listings WHERE id=?', [req.params.id]); res.json({ ok: true }); }));
app.patch('/api/listings/:id/beds', need('landlord'), wrap(async (req, res) => {
  const d = parseInt(req.body.delta, 10); if (!(d >= -50 && d <= 50)) throw bad('Invalid change.');
  const l = await ownListing(req, req.params.id); if (l.owner_id !== req.user.id) throw new HttpError(403, 'That is not your listing.');
  await q('UPDATE listings SET beds = GREATEST(0, beds + ?) WHERE id=?', [d, req.params.id]); res.json({ ok: true });
}));
app.patch('/api/listings/:id/verified', need('admin'), wrap(async (req, res) => { await q('UPDATE listings SET verified=? WHERE id=?', [req.body.verified ? 1 : 0, req.params.id]); res.json({ ok: true }); }));

/* escrow bookings */
app.post('/api/bookings', need('user'), wrap(async (req, res) => {
  const lid = str(req.body.listingId, 32), c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [r] = await c.query('SELECT * FROM listings WHERE id=? FOR UPDATE', [lid]);
    if (!r.length) throw new HttpError(404, 'That place no longer exists.');
    if (r[0].beds < 1) throw new HttpError(409, 'No beds or units are left for this place.');
    const id = /^b_[a-z0-9]{3,20}$/.test(req.body.id || '') ? req.body.id : uid('b');
    await c.query('INSERT INTO bookings (id,listing_id,user_id,landlord_id,amount,status,created_at) VALUES (?,?,?,?,?,?,?)', [id, lid, req.user.id, r[0].owner_id, r[0].price, 'held', nowStr()]);
    await c.query('UPDATE listings SET beds = beds - 1 WHERE id=?', [lid]);
    await c.commit(); res.json({ ok: true });
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}));
app.patch('/api/bookings/:id', need('user', 'admin'), wrap(async (req, res) => {
  const status = req.body.status, c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [r] = await c.query('SELECT * FROM bookings WHERE id=? FOR UPDATE', [req.params.id]);
    if (!r.length) throw new HttpError(404, 'Booking not found.');
    const b = r[0], admin = req.user.role === 'admin';
    if (admin ? !(['released', 'refunded'].includes(status) && ['held', 'disputed'].includes(b.status)) : !(b.user_id === req.user.id && b.status === 'held' && ['released', 'refunded', 'disputed'].includes(status))) throw new HttpError(403, 'That change is not allowed.');
    await c.query('UPDATE bookings SET status=? WHERE id=?', [status, b.id]);
    if (status === 'refunded' && b.listing_id) await c.query('UPDATE listings SET beds = beds + 1 WHERE id=?', [b.listing_id]);
    await c.commit(); res.json({ ok: true });
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}));

/* visits */
app.post('/api/visits', need('user'), wrap(async (req, res) => {
  const lid = str(req.body.listingId, 32), date = String(req.body.date || ''), time = str(req.body.time, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !time) throw bad('Pick a date and time.');
  const l = await q('SELECT id FROM listings WHERE id=?', [lid]); if (!l.length) throw new HttpError(404, 'That place no longer exists.');
  const id = /^v_[a-z0-9]{3,20}$/.test(req.body.id || '') ? req.body.id : uid('v');
  await q('INSERT INTO visits (id,listing_id,user_id,visit_date,visit_time,created_at) VALUES (?,?,?,?,?,?)', [id, lid, req.user.id, date, time, nowStr()]);
  res.json({ ok: true });
}));
app.delete('/api/visits/:id', need('user', 'admin'), wrap(async (req, res) => {
  await q(req.user.role === 'admin' ? 'DELETE FROM visits WHERE id=?' : 'DELETE FROM visits WHERE id=? AND user_id=?', req.user.role === 'admin' ? [req.params.id] : [req.params.id, req.user.id]); res.json({ ok: true });
}));

/* landlord access requests */
app.post('/api/requests', wrap(async (req, res) => {
  const b = req.body, name = str(b.name, 80), email = str(b.email, 120), prop = str(b.property, 120), msg = str(b.message, 1000);
  if (!name || !email || !prop || !msg || !/^\d{10}$/.test(String(b.phone || '')) || AREAS.indexOf(b.area) < 0) throw bad('Please fill in every field correctly.');
  await q('INSERT INTO landlord_requests (id,name,phone,email,area,property_name,message,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)', [uid('r'), name, String(b.phone), email.toLowerCase(), b.area, prop, msg, 'pending', nowStr()]);
  res.json({ ok: true });
}));
app.patch('/api/requests/:id', need('admin'), wrap(async (req, res) => {
  const r = await q('SELECT * FROM landlord_requests WHERE id=?', [req.params.id]);
  if (!r.length) throw new HttpError(404, 'Request not found.');
  if (r[0].status !== 'pending') throw new HttpError(409, 'That request was already handled.');
  const approve = !!req.body.approve; let note = '';
  await q('UPDATE landlord_requests SET status=? WHERE id=?', [approve ? 'approved' : 'rejected', r[0].id]);
  if (approve) {
    const u = await q('SELECT id,role FROM users WHERE LOWER(email)=?', [r[0].email.toLowerCase()]);
    if (u.length) { if (u[0].role === 'user') await q("UPDATE users SET role='landlord' WHERE id=?", [u[0].id]); }
    else {
      let un = r[0].email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.\-]/g, '').slice(0, 16) || 'landlord';
      while ((await q('SELECT id FROM users WHERE username=?', [un])).length) un = un.slice(0, 14) + Math.floor(Math.random() * 90 + 10);
      const phoneTaken = (await q('SELECT id FROM users WHERE phone=?', [r[0].phone])).length;
      if (phoneTaken) throw new HttpError(409, 'That mobile number already belongs to another account. Please ask the applicant to use a different one.');
      await q('INSERT INTO users (id,name,username,email,phone,password_hash,role,created_at) VALUES (?,?,?,?,?,?,?,?)', [uid('u'), r[0].name, un, r[0].email.toLowerCase(), r[0].phone, bcrypt.hashSync(un + '-password', 10), 'landlord', nowStr()]);
      note = ' A new landlord account was created: username "' + un + '", temporary password "' + un + '-password". Ask them to change it.';
    }
  }
  res.json({ ok: true, note });
}));

/* user management */
app.patch('/api/users/:id/role', need('admin'), wrap(async (req, res) => {
  if (!['user', 'landlord'].includes(req.body.role)) throw bad('Invalid role.');
  const u = await q('SELECT id,role FROM users WHERE id=?', [req.params.id]);
  if (!u.length || u[0].role === 'admin' || u[0].id === req.user.id) throw new HttpError(403, 'That account cannot be changed.');
  await q('UPDATE users SET role=? WHERE id=?', [req.body.role, req.params.id]); res.json({ ok: true });
}));
app.delete('/api/users/:id', need('admin'), wrap(async (req, res) => {
  if (req.params.id === req.user.id) throw new HttpError(403, 'You cannot remove your own account.');
  await q('DELETE FROM users WHERE id=?', [req.params.id]); res.json({ ok: true });
}));
app.post('/api/reset', need('admin'), wrap(async (req, res) => {
  const c = await pool.getConnection();
  try {
    await c.query('SET FOREIGN_KEY_CHECKS=0');
    for (const t of ['saved_listings', 'visits', 'bookings', 'landlord_requests', 'listings', 'sessions', 'users']) await c.query('TRUNCATE TABLE ' + t);
    await c.query('SET FOREIGN_KEY_CHECKS=1');
  } finally { c.release(); }
  await seedDatabase(); res.clearCookie('sid'); res.json({ ok: true });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  console.error(err); res.status(500).json({ error: 'Something went wrong on the server.' });
});

initDatabase().then(() => {
  const port = +(process.env.PORT || 3000);
  app.listen(port, () => console.log('Aavas is running at http://localhost:' + port));
}).catch((e) => {
  console.error('\nCould not set up the database: ' + e.message);
  if (e.code === 'ER_ACCESS_DENIED_ERROR') console.error('Check DB_USER and DB_PASSWORD in your .env file.');
  if (e.code === 'ECONNREFUSED') console.error('MySQL is not running on ' + DB.host + ':' + DB.port + '. Start the MySQL service and try again.');
  process.exit(1);
});
