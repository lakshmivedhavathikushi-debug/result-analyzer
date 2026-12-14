/* Result Analyzer server – logins, roles and shared result storage.
 * No npm packages needed. Requires Node.js 22.13+ (uses the built-in node:sqlite).
 *   node server/server.js            (PORT=3000 HOST=0.0.0.0 by default)
 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

// command-line options override environment variables: --port=3000 --host=0.0.0.0 --data=./data
for (const a of process.argv.slice(2)) {
  const m = a.match(/^--(port|host|data)=(.+)$/);
  if (m) process.env[{ port: 'PORT', host: 'HOST', data: 'DATA_DIR' }[m[1]]] = m[2];
}
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const SECURE_COOKIE = process.env.SECURE_COOKIE === '1';      // set when served over HTTPS
const SESSION_HOURS = +process.env.SESSION_HOURS || 12;
const MAX_BODY = 30 * 1024 * 1024;
const ROLES = ['admin', 'exam', 'viewer'];

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'result-analyzer.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','exam','viewer')), pw_hash TEXT NOT NULL, pw_salt TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), last_login TEXT);
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS results (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, batch TEXT, program TEXT, semester TEXT, exam_year TEXT,
    students INTEGER, files TEXT, data TEXT NOT NULL,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL, uploaded_at TEXT NOT NULL DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS subjects (code TEXT PRIMARY KEY, name TEXT, area TEXT, cia_max REAL, see_max REAL, faculty TEXT);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')), user_id INTEGER, username TEXT,
    action TEXT NOT NULL, detail TEXT, ip TEXT);
`);
if (!db.prepare('PRAGMA table_info(subjects)').all().some(c => c.name === 'faculty')) db.exec('ALTER TABLE subjects ADD COLUMN faculty TEXT');
if (!db.prepare('PRAGMA table_info(subjects)').all().some(c => c.name === 'group_by')) db.exec('ALTER TABLE subjects ADD COLUMN group_by TEXT');   // which section a subject uses: auto | class | batch | all

// ---------- helpers ----------
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
function hashPassword(pw, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { hash, salt };
}
function checkPassword(pw, hash, salt) {
  const h = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  const ref = Buffer.from(hash, 'hex');
  return ref.length === h.length && crypto.timingSafeEqual(ref, h);
}
const DUMMY = hashPassword('dummy-password-for-timing');
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain letters and numbers.';
  return null;
}
const cleanText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max || 200) : '');
const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
const publicUser = u => u && ({ id: u.id, username: u.username, name: u.name, role: u.role, active: !!u.active, mustChange: !!u.must_change, createdAt: u.created_at, lastLogin: u.last_login });
function audit(req, action, detail) {
  db.prepare('INSERT INTO audit (user_id, username, action, detail, ip) VALUES (?,?,?,?,?)')
    .run(req.user ? req.user.id : null, req.user ? req.user.username : null, action, detail || null, clientIp(req));
}
function clientIp(req) {
  return (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
}

// ---------- sessions ----------
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function cookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${SECURE_COOKIE ? '; Secure' : ''}`;
}
function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)').run(sha256(token), userId, now + SESSION_HOURS * 3600e3, now);
  db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(userId);
  res.setHeader('Set-Cookie', cookie('ra_sid', token, SESSION_HOURS * 3600));
}
function sessionUser(req) {
  const token = parseCookies(req).ra_sid;
  if (!token) return null;
  const row = db.prepare('SELECT s.token_hash, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').get(sha256(token));
  if (!row) return null;
  if (row.expires_at < Date.now() || !row.active) { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash); return null; }
  // sliding expiry
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(Date.now() + SESSION_HOURS * 3600e3, row.token_hash);
  req.sessionHash = row.token_hash;
  return row;
}
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 3600e3).unref();

// ---------- login throttling ----------
const failures = new Map();   // key -> {count, until}
function throttled(key) { const f = failures.get(key); return f && f.until > Date.now(); }
function recordFailure(key) {
  const f = failures.get(key) || { count: 0, until: 0 };
  f.count++; if (f.count >= 5) { f.until = Date.now() + 15 * 60e3; f.count = 0; }
  failures.set(key, f);
}

// ---------- HTTP plumbing ----------
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
function send(res, status, body, headers) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  const data = isJson ? JSON.stringify(body) : body;
  res.writeHead(status, Object.assign({}, SEC_HEADERS, isJson ? { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } : {}, headers || {}));
  res.end(data);
}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new HttpError(413, 'Upload is too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new HttpError(400, 'Invalid JSON.')); }
    });
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.resolve(PUBLIC, '.' + path.posix.normalize(rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const headers = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600' };
    res.writeHead(200, Object.assign({}, SEC_HEADERS, headers));
    fs.createReadStream(file).pipe(res);
  });
}

// ---------- routes ----------
const routes = [];
function route(method, pattern, opts, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, opts, handler });
}
const need = (req, roles) => {
  if (!req.user) throw new HttpError(401, 'Please log in.');
  if (roles && !roles.includes(req.user.role)) throw new HttpError(403, 'You do not have permission to do this.');
};
const EDITORS = ['admin', 'exam'];

route('GET', '/api/status', { public: true }, req => ({ setupNeeded: userCount() === 0, user: req.user ? publicUser(req.user) : null }));

route('POST', '/api/setup', { public: true }, (req, res, body) => {
  if (userCount() > 0) throw new HttpError(409, 'Setup is already complete.');
  const username = cleanText(body.username, 50), name = cleanText(body.name, 100) || username;
  if (!/^[A-Za-z0-9._-]{3,50}$/.test(username)) throw new HttpError(400, 'Username: 3–50 letters, numbers, dots, dashes or underscores.');
  const p = passwordProblem(body.password); if (p) throw new HttpError(400, p);
  const { hash, salt } = hashPassword(body.password);
  const id = db.prepare("INSERT INTO users (username, name, role, pw_hash, pw_salt) VALUES (?,?,'admin',?,?)").run(username, name, hash, salt).lastInsertRowid;
  createSession(res, id);
  req.user = { id, username };
  audit(req, 'setup', 'First admin account created');
  return { ok: true };
});

route('POST', '/api/login', { public: true }, (req, res, body) => {
  const username = cleanText(body.username, 50), password = typeof body.password === 'string' ? body.password : '';
  const key = username.toLowerCase() + '|' + clientIp(req);
  if (throttled(key)) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  const ok = u ? checkPassword(password, u.pw_hash, u.pw_salt) : (checkPassword(password, DUMMY.hash, DUMMY.salt), false);
  if (!ok || !u.active) {
    recordFailure(key);
    db.prepare('INSERT INTO audit (username, action, detail, ip) VALUES (?,?,?,?)').run(username, 'login-failed', u && !u.active ? 'Account disabled' : null, clientIp(req));
    throw new HttpError(401, 'Wrong username or password.');
  }
  failures.delete(key);
  createSession(res, u.id);
  req.user = u; audit(req, 'login');
  return { user: publicUser(u) };
});

route('POST', '/api/logout', {}, (req, res) => {
  if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
  res.setHeader('Set-Cookie', cookie('ra_sid', '', 0));
  return { ok: true };
});

route('GET', '/api/me', {}, req => { need(req); return { user: publicUser(req.user) }; });

route('POST', '/api/me/password', {}, (req, res, body) => {
  need(req);
  if (!checkPassword(String(body.current || ''), req.user.pw_hash, req.user.pw_salt)) throw new HttpError(400, 'Current password is wrong.');
  const p = passwordProblem(body.password); if (p) throw new HttpError(400, p);
  const { hash, salt } = hashPassword(body.password);
  db.prepare('UPDATE users SET pw_hash = ?, pw_salt = ?, must_change = 0 WHERE id = ?').run(hash, salt, req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, req.sessionHash);   // log out other devices
  audit(req, 'password-changed');
  return { ok: true };
});

// results
route('GET', '/api/results', {}, req => {
  need(req);
  return db.prepare(`SELECT r.id, r.title, r.batch, r.program, r.semester, r.exam_year AS examYear, r.students, r.files, r.uploaded_at AS uploadedAt, u.name AS uploadedBy
    FROM results r LEFT JOIN users u ON u.id = r.uploaded_by ORDER BY r.uploaded_at DESC, r.id DESC`).all()
    .map(r => Object.assign(r, { files: JSON.parse(r.files || '[]') }));
});
route('GET', '/api/results/:id', {}, (req, res, body, p) => {
  need(req);
  const r = db.prepare('SELECT id, title, batch, data FROM results WHERE id = ?').get(+p.id);
  if (!r) throw new HttpError(404, 'Result set not found.');
  return { id: r.id, title: r.title, batch: r.batch, dataset: JSON.parse(r.data) };
});
function validateDataset(d) {
  if (!d || !Array.isArray(d.students) || !d.students.length) throw new HttpError(400, 'No student data in upload.');
  if (d.students.length > 20000) throw new HttpError(400, 'Too many students in one upload.');
  for (const s of d.students) {
    if (!s || typeof s !== 'object' || typeof s.subjects !== 'object' || !Array.isArray(s.order)) throw new HttpError(400, 'Upload has an unexpected format.');
  }
}
route('POST', '/api/results', {}, (req, res, body) => {
  need(req, EDITORS);
  const d = body.dataset; validateDataset(d);
  const m = d.meta || {};
  const title = cleanText(body.title, 150) || [m.program, m.semester && 'Sem ' + m.semester, m.examYear].filter(Boolean).join(' · ') || 'Untitled results';
  const batch = cleanText(body.batch, 50);
  const files = (d.files || []).map(f => ({ name: cleanText(f.name, 200), pages: f.pages || null, layout: cleanText(f.layout, 200), students: f.students || null }));
  const id = db.prepare('INSERT INTO results (title, batch, program, semester, exam_year, students, files, data, uploaded_by) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(title, batch, cleanText(m.program, 50), cleanText(m.semester, 20), cleanText(m.examYear, 50), d.students.length, JSON.stringify(files), JSON.stringify(d), req.user.id).lastInsertRowid;
  audit(req, 'result-uploaded', `#${id} ${title} (${d.students.length} students)`);
  return { id };
});
route('PATCH', '/api/results/:id', {}, (req, res, body, p) => {
  need(req, EDITORS);
  const r = db.prepare('SELECT id, title FROM results WHERE id = ?').get(+p.id); if (!r) throw new HttpError(404, 'Result set not found.');
  const title = cleanText(body.title, 150); if (!title) throw new HttpError(400, 'Title is required.');
  db.prepare('UPDATE results SET title = ?, batch = ? WHERE id = ?').run(title, cleanText(body.batch, 50), r.id);
  audit(req, 'result-renamed', `#${r.id} "${r.title}" → "${title}"`);
  return { ok: true };
});
// fill missing student details (section, seat type, gender, UG course) in a saved result set
route('POST', '/api/results/:id/details', {}, (req, res, body, p) => {
  need(req, EDITORS);
  const r = db.prepare('SELECT id, title, data FROM results WHERE id = ?').get(+p.id); if (!r) throw new HttpError(404, 'Result set not found.');
  const d = JSON.parse(r.data);
  const keys = ['section', 'seat', 'gender', 'ug', 'major', 'minor'], det = body && typeof body.details === 'object' && body.details ? body.details : {};
  let n = 0;
  for (const s of d.students) {
    const x = det[s.usn]; if (!x || typeof x !== 'object') continue;
    for (const k of keys) { const v = cleanText(x[k], 120); if (v && !s[k]) { s[k] = v; n++; } }   // only fills blanks, never overwrites
    if (x.batches && typeof x.batches === 'object') for (const [a, v] of Object.entries(x.batches).slice(0, 20)) {   // specialisation batch per area, e.g. Finance -> A
      const area = cleanText(a, 60), b = cleanText(v, 20); if (!area || !b) continue;
      s.batches = s.batches || {}; if (!s.batches[area]) { s.batches[area] = b; n++; }
    }
  }
  const src = (Array.isArray(body.files) ? body.files : []).map(f => cleanText(f, 200)).filter(Boolean);
  if (n) d.detailFiles = (d.detailFiles || []).concat(src.map(name => ({ name, filled: n })));
  if (n) db.prepare('UPDATE results SET data = ? WHERE id = ?').run(JSON.stringify(d), r.id);
  audit(req, 'details-filled', `#${r.id} ${r.title}: ${n} value(s) from ${src.join(', ') || 'upload'}`);
  return { filled: n };
});
route('DELETE', '/api/results/:id', {}, (req, res, body, p) => {
  need(req, EDITORS);
  const r = db.prepare('SELECT id, title FROM results WHERE id = ?').get(+p.id); if (!r) throw new HttpError(404, 'Result set not found.');
  db.prepare('DELETE FROM results WHERE id = ?').run(r.id);
  audit(req, 'result-deleted', `#${r.id} ${r.title}`);
  return { ok: true };
});

// subject names & rules
route('GET', '/api/subjects', {}, req => {
  need(req);
  const out = {};
  for (const s of db.prepare('SELECT * FROM subjects').all()) out[s.code] = { name: s.name || undefined, area: s.area || undefined, ciaMax: s.cia_max || undefined, seeMax: s.see_max || undefined, faculty: s.faculty || undefined, groupBy: s.group_by || undefined };
  return out;
});
route('PUT', '/api/subjects', {}, (req, res, body) => {
  need(req, EDITORS);
  const entries = Object.entries(body || {}).slice(0, 2000);
  const up = db.prepare(`INSERT INTO subjects (code, name, area, cia_max, see_max, faculty, group_by) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET name = excluded.name, area = excluded.area, cia_max = excluded.cia_max, see_max = excluded.see_max, faculty = excluded.faculty, group_by = excluded.group_by`);
  const grp = v => (['class', 'batch', 'all'].includes(v) ? v : null);
  const num = v => (v === '' || v == null || isNaN(+v) || +v <= 0 || +v > 1000 ? null : +v);
  db.exec('BEGIN');
  try {
    for (const [code, v] of entries) {
      if (!/^\d{2}[A-Z]{2,5}\d{3}[A-Z]?$/.test(code)) continue;
      up.run(code, cleanText(v && v.name, 200) || null, cleanText(v && v.area, 60) || null, num(v && v.ciaMax), num(v && v.seeMax), cleanText(v && v.faculty, 400) || null, grp(v && v.groupBy));
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  audit(req, 'subjects-updated', entries.map(e => e[0]).slice(0, 20).join(', ') + (entries.length > 20 ? ` (+${entries.length - 20})` : ''));
  return { ok: true };
});
route('GET', '/api/rules', {}, req => {
  need(req);
  const r = db.prepare("SELECT value FROM settings WHERE key = 'rules'").get();
  return r ? JSON.parse(r.value) : {};
});
route('PUT', '/api/rules', {}, (req, res, body) => {
  need(req, EDITORS);
  const out = {};
  for (const k of ['ciaMax', 'seeMax', 'ciaMinPct', 'seeMinPct', 'commonPct', 'slowPct', 'advPct', 'borderline', 'attTarget', 'attL1', 'attL2', 'attL3', 'attCiaW', 'attGoal']) if (body[k] != null && !isNaN(+body[k]) && +body[k] >= 0 && +body[k] <= 1000) out[k] = +body[k];
  db.prepare("INSERT INTO settings (key, value) VALUES ('rules', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(out));
  audit(req, 'rules-updated', JSON.stringify(out));
  return out;
});

// users (admin only)
route('GET', '/api/users', {}, req => { need(req, ['admin']); return db.prepare('SELECT * FROM users ORDER BY role, name').all().map(publicUser); });
route('POST', '/api/users', {}, (req, res, body) => {
  need(req, ['admin']);
  const username = cleanText(body.username, 50), name = cleanText(body.name, 100);
  if (!/^[A-Za-z0-9._-]{3,50}$/.test(username)) throw new HttpError(400, 'Username: 3–50 letters, numbers, dots, dashes or underscores.');
  if (!name) throw new HttpError(400, 'Name is required.');
  if (!ROLES.includes(body.role)) throw new HttpError(400, 'Choose a role.');
  const p = passwordProblem(body.password); if (p) throw new HttpError(400, p);
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw new HttpError(409, 'That username is already taken.');
  const { hash, salt } = hashPassword(body.password);
  const id = db.prepare('INSERT INTO users (username, name, role, pw_hash, pw_salt, must_change) VALUES (?,?,?,?,?,1)').run(username, name, body.role, hash, salt).lastInsertRowid;
  audit(req, 'user-created', `${username} (${body.role})`);
  return { id };
});
route('PATCH', '/api/users/:id', {}, (req, res, body, p) => {
  need(req, ['admin']);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(+p.id); if (!u) throw new HttpError(404, 'User not found.');
  const adminsLeft = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?").get(u.id).n;
  const changes = [];
  if (body.name != null) { const n = cleanText(body.name, 100); if (!n) throw new HttpError(400, 'Name is required.'); db.prepare('UPDATE users SET name = ? WHERE id = ?').run(n, u.id); changes.push('name'); }
  if (body.role != null && body.role !== u.role) {
    if (!ROLES.includes(body.role)) throw new HttpError(400, 'Unknown role.');
    if (u.role === 'admin' && adminsLeft === 0) throw new HttpError(400, 'There must be at least one active admin.');
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(body.role, u.id); changes.push('role → ' + body.role);
  }
  if (body.active != null && !!body.active !== !!u.active) {
    if (!body.active && u.id === req.user.id) throw new HttpError(400, 'You cannot disable your own account.');
    if (!body.active && u.role === 'admin' && adminsLeft === 0) throw new HttpError(400, 'There must be at least one active admin.');
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(body.active ? 1 : 0, u.id); changes.push(body.active ? 'enabled' : 'disabled');
    if (!body.active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  }
  if (body.password != null) {
    const pp = passwordProblem(body.password); if (pp) throw new HttpError(400, pp);
    const { hash, salt } = hashPassword(body.password);
    db.prepare('UPDATE users SET pw_hash = ?, pw_salt = ?, must_change = 1 WHERE id = ?').run(hash, salt, u.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); changes.push('password reset');
  }
  audit(req, 'user-updated', `${u.username}: ${changes.join(', ') || 'no change'}`);
  return { ok: true };
});
route('DELETE', '/api/users/:id', {}, (req, res, body, p) => {
  need(req, ['admin']);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(+p.id); if (!u) throw new HttpError(404, 'User not found.');
  if (u.id === req.user.id) throw new HttpError(400, 'You cannot delete your own account.');
  if (u.role === 'admin' && db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?").get(u.id).n === 0) throw new HttpError(400, 'There must be at least one active admin.');
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  audit(req, 'user-deleted', u.username);
  return { ok: true };
});
route('GET', '/api/audit', {}, req => { need(req, ['admin']); return db.prepare('SELECT at, username, action, detail, ip FROM audit ORDER BY id DESC LIMIT 500').all(); });

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain' });
      return serveStatic(req, res, url.pathname);
    }
    const r = routes.find(r => r.method === req.method && r.re.test(url.pathname));
    if (!r) throw new HttpError(404, 'Not found.');
    const params = {}; const m = url.pathname.match(r.re); r.keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1]));
    let body = {};
    if (req.method !== 'GET') {
      // CSRF defence: state-changing calls must be same-origin JSON requests from the app
      if (req.headers['x-ra'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(403, 'Request blocked.');
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Request blocked (cross-site).');
      body = await readBody(req);
    }
    req.user = sessionUser(req);
    if (req.user && req.user.must_change && !r.opts.public && !['/api/me', '/api/me/password', '/api/logout'].includes(url.pathname))
      throw new HttpError(403, 'Please change your password first.');
    const out = await r.handler(req, res, body, params);
    send(res, 200, out == null ? { ok: true } : out);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(new Date().toISOString(), req.method, url.pathname, e);
    if (!res.headersSent) send(res, status, { error: status === 500 ? 'Something went wrong on the server.' : e.message });
  }
});
server.listen(PORT, HOST, () => {
  const nets = require('node:os').networkInterfaces();
  const ips = Object.values(nets).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address);
  console.log(`Result Analyzer running.\n  On this computer:  http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  On the network:    http://${ip}:${PORT}`);
  console.log(`  Data folder: ${DATA_DIR}`);
  if (userCount() === 0) console.log('  First visit will ask you to create the admin account.');
});
