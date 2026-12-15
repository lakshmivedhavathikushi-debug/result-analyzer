/* Stand-in for server/server.js when the app runs as a plain web page (GitHub Pages).
 * It answers the app's fetch('/api/...') calls inside the browser.
 * Nothing is saved: uploads, marks, names and settings live in this tab's memory only and are gone when the tab
 * is closed or reloaded. There are no accounts here (a web page without a server cannot check passwords). */
(function () {
  'use strict';
  const USER = { id: 1, username: 'local', name: 'This tab', role: 'exam', active: true, mustChange: false, createdAt: null, lastLogin: null };

  // ---------- storage: this tab's memory ----------
  const memory = new Map();
  const get = async (key, fallback) => (memory.has(key) ? memory.get(key) : fallback);
  const set = async (key, value) => { memory.set(key, value); };
  const del = async key => { memory.delete(key); };

  // ---------- results left behind by earlier versions of this page, which did save in the browser ----------
  const OLD_DB = 'result-analyzer', OLD_LS = 'ra.dataset.v1';   // OLD_LS: the first single-file version
  function readOld() {
    return new Promise(resolve => {
      let req; try { req = indexedDB.open(OLD_DB); } catch (e) { return resolve(null); }
      req.onupgradeneeded = () => req.transaction.abort();   // there was none: do not create one
      req.onerror = e => { e.preventDefault(); resolve(null); };
      req.onsuccess = () => {
        const db = req.result, out = new Map();
        if (!db.objectStoreNames.contains('kv')) { db.close(); return resolve(null); }
        const tx = db.transaction('kv');
        tx.objectStore('kv').openCursor().onsuccess = e => { const c = e.target.result; if (c) { out.set(c.key, c.value); c.continue(); } };
        tx.oncomplete = () => { db.close(); resolve(out); };
        tx.onerror = () => { db.close(); resolve(null); };
      };
    });
  }
  const deleteOld = () => new Promise((resolve, reject) => {
    const q = indexedDB.deleteDatabase(OLD_DB);
    q.onsuccess = () => resolve();
    q.onerror = () => reject(new Error('The browser could not delete it.'));
    q.onblocked = () => reject(new Error('Close other tabs of this site, then try again.'));
  });

  // ---------- notice, leave warning ----------
  let leaving = false;
  const loaded = () => (memory.get('results') || []).length > 0;
  window.addEventListener('beforeunload', e => { if (loaded() && !leaving) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });   // "Back" must not bring the marks back
  async function notice() {
    const bar = document.createElement('div');
    bar.id = 'webNotice'; bar.className = 'noprint';
    bar.innerHTML = '<span><b>Nothing is saved on this website.</b> Uploads stay in this tab only and are cleared when you close or reload it. Download your Excel first.</span><button class="btn small" id="webClear">Clear now</button>';
    document.body.prepend(bar);
    document.getElementById('webClear').onclick = () => {
      if (loaded() && !confirm('Clear all uploaded results from this tab? Anything you have not downloaded is lost.')) return;
      leaving = true; location.reload();
    };
    const old = await readOld(), list = (old && old.get('results')) || [];
    let first = false; try { first = !!localStorage.getItem(OLD_LS); } catch (e) { /* storage blocked */ }
    const n = list.length + (first ? 1 : 0);
    if (!n) return;
    const o = document.createElement('div');
    o.id = 'webOld'; o.className = 'noprint';
    o.innerHTML = `<span><b>${n} result set(s) from before are still saved in this browser.</b> Anyone using this browser can open them.</span>${list.length ? '<button class="btn small" id="oldOpen">Open in this tab</button>' : ''}<button class="btn small" id="oldDelete">Delete permanently</button>`;
    bar.after(o);
    if (list.length) document.getElementById('oldOpen').onclick = async () => {
      if (loaded() && !confirm('This replaces the results open in this tab. Continue?')) return;
      memory.clear(); old.forEach((v, k) => memory.set(k, v));
      if (window.RAReload) await window.RAReload();
    };
    document.getElementById('oldDelete').onclick = async () => {
      if (!confirm(`Permanently delete ${n} saved result set(s) from this browser? This cannot be undone.`)) return;
      try { await deleteOld(); if (first) localStorage.removeItem(OLD_LS); o.remove(); } catch (e) { alert(e.message); }
    };
  }
  notice();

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
