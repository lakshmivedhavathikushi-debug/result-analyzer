/* Stand-in for server/server.js when the app runs as a plain web page (GitHub Pages).
 * It answers the app's fetch('/api/...') calls inside the browser and keeps the data
 * in this browser's IndexedDB (or in memory if the browser blocks storage).
 * There are no accounts here: everyone using the page is "Exam cell" in their own browser. */
(function () {
  'use strict';
  const USER = { id: 1, username: 'local', name: 'This browser', role: 'exam', active: true, mustChange: false, createdAt: null, lastLogin: null };

  // ---------- storage ----------
  const memory = new Map();
  let dbPromise = null;
  function openDb() {
    if (!dbPromise) dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open('result-analyzer', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbPromise;
  }
  async function get(key, fallback) {
    const db = await openDb();
    if (!db) return memory.has(key) ? memory.get(key) : fallback;
    return new Promise(resolve => {
      const r = db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => resolve(r.result === undefined ? fallback : r.result);
      r.onerror = () => resolve(fallback);
    });
  }
  async function set(key, value) {
    const db = await openDb();
    if (!db) { memory.set(key, value); return; }
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new HttpError(500, 'Could not save in this browser: ' + ((tx.error && tx.error.message) || 'storage is full or blocked.')));
    });
  }
  async function del(key) {
    const db = await openDb();
    if (!db) { memory.delete(key); return; }
    return new Promise(resolve => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').delete(key);
      tx.oncomplete = tx.onerror = () => resolve();
    });
  }

  // ---------- helpers (same rules as the server) ----------
  class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  const cleanText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max || 200) : '');
  const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
  function validateDataset(d) {
    if (!d || !Array.isArray(d.students) || !d.students.length) throw new HttpError(400, 'No student data in upload.');
    if (d.students.length > 20000) throw new HttpError(400, 'Too many students in one upload.');
    for (const s of d.students) {
      if (!s || typeof s !== 'object' || typeof s.subjects !== 'object' || !Array.isArray(s.order)) throw new HttpError(400, 'Upload has an unexpected format.');
    }
  }
  async function findResult(id) {
    const list = await get('results', []);
    const r = list.find(x => x.id === id);
    if (!r) throw new HttpError(404, 'Result set not found.');
    return { list, r };
  }
  const notHere = () => { throw new HttpError(403, 'This is not available in the web version. It needs the Result Analyzer server.'); };

  // ---------- routes ----------
  const routes = [
    ['GET', '/api/status', () => ({ setupNeeded: false, user: USER })],
    ['GET', '/api/me', () => ({ user: USER })],
    ['POST', '/api/login', () => ({ user: USER })],
    ['POST', '/api/setup', () => ({ ok: true })],
    ['POST', '/api/logout', () => ({ ok: true })],
    ['POST', '/api/me/password', notHere],

    ['GET', '/api/results', async () => {
      const list = await get('results', []);
      return list.slice().sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || '') || b.id - a.id);
    }],
    ['GET', '/api/results/:id', async p => {
      const { r } = await findResult(+p.id);
      return { id: r.id, title: r.title, batch: r.batch, dataset: await get('result:' + r.id, null) };
    }],
    ['POST', '/api/results', async (p, body) => {
      const d = body.dataset; validateDataset(d);
      const m = d.meta || {};
      const title = cleanText(body.title, 150) || [m.program, m.semester && 'Sem ' + m.semester, m.examYear].filter(Boolean).join(' · ') || 'Untitled results';
      const files = (d.files || []).map(f => ({ name: cleanText(f.name, 200), pages: f.pages || null, layout: cleanText(f.layout, 200), students: f.students || null }));
      const id = (await get('nextId', 1));
      await set('result:' + id, d);
      const list = await get('results', []);
      list.push({ id, title, batch: cleanText(body.batch, 50), program: cleanText(m.program, 50), semester: cleanText(m.semester, 20), examYear: cleanText(m.examYear, 50),
        students: d.students.length, files, uploadedAt: now(), uploadedBy: USER.name });
      await set('results', list);
      await set('nextId', id + 1);
      return { id };
    }],
    ['PATCH', '/api/results/:id', async (p, body) => {
      const { list, r } = await findResult(+p.id);
      const title = cleanText(body.title, 150); if (!title) throw new HttpError(400, 'Title is required.');
      r.title = title; r.batch = cleanText(body.batch, 50);
      await set('results', list);
      return { ok: true };
    }],
    ['POST', '/api/results/:id/details', async (p, body) => {
      const { r } = await findResult(+p.id);
      const d = await get('result:' + r.id, null); if (!d) throw new HttpError(404, 'Result set not found.');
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
      if (n) await set('result:' + r.id, d);
      return { filled: n };
    }],
    ['DELETE', '/api/results/:id', async p => {
      const { list, r } = await findResult(+p.id);
      await set('results', list.filter(x => x !== r));
      await del('result:' + r.id);
      return { ok: true };
    }],

    ['GET', '/api/subjects', () => get('subjects', {})],
    ['PUT', '/api/subjects', async (p, body) => {
      const subs = await get('subjects', {});
      const num = v => (v === '' || v == null || isNaN(+v) || +v <= 0 || +v > 1000 ? undefined : +v);
      for (const [code, v] of Object.entries(body || {}).slice(0, 2000)) {
        if (!/^\d{2}[A-Z]{2,5}\d{3}[A-Z]?$/.test(code)) continue;
        subs[code] = { name: cleanText(v && v.name, 200) || undefined, area: cleanText(v && v.area, 60) || undefined, ciaMax: num(v && v.ciaMax), seeMax: num(v && v.seeMax), faculty: cleanText(v && v.faculty, 400) || undefined, groupBy: ['class', 'batch', 'all'].includes(v && v.groupBy) ? v.groupBy : undefined };
      }
      await set('subjects', JSON.parse(JSON.stringify(subs)));
      return { ok: true };
    }],
    ['GET', '/api/rules', () => get('rules', {})],
    ['PUT', '/api/rules', async (p, body) => {
      const out = {};
      for (const k of ['ciaMax', 'seeMax', 'ciaMinPct', 'seeMinPct', 'commonPct', 'slowPct', 'advPct', 'borderline', 'attTarget', 'attL1', 'attL2', 'attL3', 'attCiaW', 'attGoal']) if (body[k] != null && !isNaN(+body[k]) && +body[k] >= 0 && +body[k] <= 1000) out[k] = +body[k];
      await set('rules', out);
      return out;
    }],

    ['GET', '/api/users', notHere], ['POST', '/api/users', notHere], ['PATCH', '/api/users/:id', notHere], ['DELETE', '/api/users/:id', notHere],
    ['GET', '/api/audit', notHere],
  ].map(([method, pattern, handler]) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    return { method, re, keys, handler };
  });

  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, opt) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.startsWith('/api/')) return realFetch(input, opt);
    const method = ((opt && opt.method) || 'GET').toUpperCase();
    const pathname = url.split('?')[0];
    try {
      const r = routes.find(r => r.method === method && r.re.test(pathname));
      if (!r) throw new HttpError(404, 'Not found.');
      const m = pathname.match(r.re), params = {};
      r.keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1]));
      let body = {};
      if (opt && typeof opt.body === 'string' && opt.body) body = JSON.parse(opt.body);
      const out = await r.handler(params, body);
      return json(200, out == null ? { ok: true } : out);
    } catch (e) {
      console.error('[local-api]', method, pathname, e);
      return json(e.status || 500, { error: e.status ? e.message : 'Something went wrong: ' + e.message });
    }
  };
})();
