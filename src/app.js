/* Result Analyzer - UI */
(function () {
  'use strict';
  const A = window.RAAnalysis, P = window.RAParser;
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, d) => v == null || v === '' || (typeof v === 'number' && isNaN(v)) ? '–' : (typeof v === 'number' && d != null ? v.toFixed(d) : v);
  const LS_CUR = 'ra.current';


  // Subject names from the MBA handbook (2026-28 scheme). Editable in the Subjects tab.
  const HANDBOOK = {
    '26MBA111': 'Marketing Management', '26MBA211': 'Application of Statistics in Business', '26MBA212': 'Economics for Managers',
    '26MBA213': 'Business Research Methods', '26MBA311': 'Managerial Accounting', '26MBA611': 'Management and Organizational Behavior',
    '26MBA811': 'Open Elective – I (MOOCs)', '26MBA812': 'Creative Expression & Visual Thinking', '26MBA711': 'IT Skills for Managers',
    '26MBA712': 'Communication and Soft Skills', '26MBA121': 'Digital Marketing', '26MBA221': 'Entrepreneurship and Start Up Management',
    '26MBA321': 'Financial Management', '26MBA421': 'Application of Operations Research in Business', '26MBA621': 'Human Resource Management',
    '26MBA422': 'Supply Chain Management', '26MBA825': 'Design Thinking for Business', '26MBA721': 'Business Analytics Skills',
    '26MBA722': 'Professional Skills', '26MBA821': 'Business Immersion', '26MBA822': 'Open Elective II (MOOC)', '26MBA823': 'Open Elective III (MOOC)',
    '26MBA824': 'Health & Wellness', '26MBA231': 'Strategic Management and Corporate Governance', '26MBA531': 'Generative AI and Prompt Engineering',
    '26MBA831': 'Social Immersion Programme', '26MBA832': 'Open Elective IV (MOOC) / Design Thinking and Creativity for Business', '26MBA833': 'Open Elective II (MOOC, 6-12 weeks)',
    '26MBA131': 'Sales and Distribution Management', '26MBA132': 'Business and Social Marketing', '26MBA133': 'Service and Retail Marketing',
    '26MBA134': 'Business Analytics for Marketing', '26MBA135': 'Consumer Behaviour and Neuro Marketing', '26MBA136': 'International Marketing',
    '26MBA137': 'Ecommerce and Digital Supply Chain Marketing', '26MBA232': 'Social Entrepreneurship and Innovation',
    '26MBA233': 'Business Model Canvas and Business Plan Development', '26MBA234': 'Entrepreneurship in Action – I', '26MBA235': 'Green & Agri tech Entrepreneurship',
    '26MBA236': 'Entrepreneurial Leadership', '26MBA237': 'Technology for Start-ups and Family Businesses', '26MBA238': 'Corporate Entrepreneurship',
    '26MBA331': 'Investment Analysis and Portfolio Management', '26MBA332': 'Business Valuation & Mergers & Acquisitions', '26MBA333': 'Tax Management',
    '26MBA334': 'Fintech & Financial Analytics', '26MBA335': 'Investment Banking and Financial Services', '26MBA336': 'Cost Management',
    '26MBA337': 'Forensic Accounting & Audit', '26MBA431': 'World Class Manufacturing', '26MBA432': 'Demand and Supply Management',
    '26MBA433': 'Logistics Design and Management', '26MBA434': 'SCM Technology and Analytics', '26MBA435': 'Service Operations Management',
    '26MBA436': 'Project Management for Operations Excellence', '26MBA437': 'Operations Strategy and Supply Chain Network Design',
    '26MBA532': 'Predictive Analytics using R', '26MBA533': 'Data Visualization and Story Telling Using Tableau', '26MBA534': 'Database Management Using MySQL',
    '26MBA535': 'Analytics Applications in Functional Areas', '26MBA536': 'Data Warehousing and Data Mining', '26MBA537': 'Big Data Analytics',
    '26MBA538': 'Applications of Generative AI', '26MBA631': 'International HRM', '26MBA632': 'Performance Management and Competency Mapping',
    '26MBA633': 'Industrial Relations and Employment Laws', '26MBA634': 'AI & HR Analytics', '26MBA635': 'Compensation and Reward Management',
    '26MBA636': 'Talent Management and Employee Engagement', '26MBA637': 'Strategic Human Resource Management', '26MBA241': 'International Business',
    '26MBA242': 'Values-Ethics-ESG', '26MBA841': 'Managerial Research Skills Lab (MRSL)', '26MBA141': 'Integrated Marketing Communication',
    '26MBA142': 'Rural and Green Marketing', '26MBA143': 'Product and Brand Management', '26MBA144': 'Customer Experience Management',
    '26MBA243': 'Entrepreneurship Ecosystem in India', '26MBA244': 'Entrepreneurship in Action - II', '26MBA245': 'Managing and Growing Family Enterprises',
    '26MBA246': 'Financial Management for Entrepreneurs', '26MBA341': 'Risk Management and Derivatives', '26MBA342': 'International Financial Management',
    '26MBA343': 'Banking and Insurance', '26MBA344': 'Behavioral Finance', '26MBA441': 'Strategic Sourcing and SRM',
    '26MBA442': 'E-Commerce and Digital Supply Chain Management', '26MBA443': 'Quality Management and Lean Six Sigma', '26MBA444': 'Cross-Functional Integration for SCM',
    '26MBA541': 'Machine Learning using Python', '26MBA542': 'Emerging Technologies', '26MBA543': 'Cybersecurity Fundamentals: Risk, Governance & Privacy',
    '26MBA544': 'Analytics for E-Commerce and Retail', '26MBA641': 'Leadership and Change Management', '26MBA642': 'Learning Organizations and Knowledge Management',
    '26MBA643': 'Managing Teams', '26MBA644': 'Learning and Development',
  };

  // ---------- state ----------
  // ---------- state (shared data lives on the server) ----------
  let me = null, resultList = [], currentId = null, dataset = null, pending = null;
  let master = {};
  let rules = Object.assign({}, A.DEFAULT_RULES);
  const ROLE_LABEL = { admin: 'Admin', exam: 'Exam cell', viewer: 'Viewer' };
  const canEdit = () => !!me && (me.role === 'admin' || me.role === 'exam');
  const isAdmin = () => !!me && me.role === 'admin';
  function withHandbook(m) {
    for (const [c, n] of Object.entries(HANDBOOK)) { if (!m[c]) m[c] = { name: n }; else if (!m[c].name) m[c].name = n; }
    return m;
  }
  async function api(method, url, body) {
    const opt = { method, credentials: 'same-origin', headers: { 'X-RA': '1' } };
    if (method !== 'GET') { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body === undefined ? {} : body); }
    const r = await fetch(url, opt);
    let data = null; try { data = await r.json(); } catch (e) { /* not json */ }
    if (r.status === 401 && me && url !== '/api/me/password') { me = null; showAuth('login', 'Your session has ended. Please sign in again.'); }
    if (r.status === 403 && data && /change your password/.test(data.error || '')) { me.mustChange = true; showAuth('change'); }
    if (!r.ok) { const err = new Error((data && data.error) || `Server error (${r.status})`); err.status = r.status; throw err; }
    return data;
  }
  const saveSubjects = obj => api('PUT', '/api/subjects', obj).catch(showErr);
  let toastTimer = null;
  function toast(msg, kind) {
    const t = $('#toast'); t.textContent = msg; t.className = 'on ' + (kind || '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', kind === 'bad' || kind === 'warn' ? 8000 : 2500);
  }
  function showErr(e) { console.error(e); toast(e && e.message ? e.message : String(e), 'bad'); }
  const when = s => { if (!s) return '–'; const d = new Date(String(s).replace(' ', 'T') + 'Z'); return isNaN(d) ? s : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
  function tempPassword() {
    const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', d = '23456789', all = a + d;
    const rnd = n => { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] % n; };
    let p = a[rnd(a.length)] + d[rnd(d.length)];
    while (p.length < 10) p += all[rnd(all.length)];
    return p.split('').sort(() => rnd(3) - 1).join('');
  }
  let R = null;              // analysis result
  let view = dataset ? 'overview' : 'upload';
  const ui = {};             // per-view filter state

  let I = null;
  function reanalyze() { R = dataset ? A.analyze(dataset, master, rules) : null; I = R ? A.insights(R) : null; for (const k in compareCache) delete compareCache[k]; }
  const subjName = code => (R && R.subjects[code] && R.subjects[code].name) || (master[code] && master[code].name) || '';
  const subjLabel = code => subjName(code) ? `${code} – ${subjName(code)}` : code;

  // ---------- small components ----------
  function statusPill(m) {
    if (m.pass) return '<span class="pill good">✓ Pass</span>';
    const map = { SEE: 'SEE fail', NSAR: 'CIA < min', AB: 'Absent', NE: 'NE', NODATA: 'No marks', SHEET: 'Fail (sheet)' };
    return `<span class="pill bad">✕ ${map[m.status] || 'Fail'}</span>`;
  }
  function resultPill(st) {
    return st.pass ? '<span class="pill good">✓ Pass</span>' : `<span class="pill bad">✕ Fail · ${st.failCount}</span>`;
  }
  function tile(k, v, d, go) {
    return `<div class="tile${go ? ' click' : ''}" ${go ? `data-go="${go}"` : ''}><div class="k">${esc(k)}</div><div class="v">${v}</div>${d ? `<div class="d">${d}</div>` : ''}</div>`;
  }
  function hbars(items, opts) {
    opts = opts || {};
    const max = opts.max || Math.max(1, ...items.map(i => i.v));
    return `<div class="hbars">${items.map(i => `<div class="hbar${i.go ? ' click' : ''}" ${i.go ? `data-go="${esc(i.go)}"` : ''} data-tip="${esc(i.tip || (i.label + ': ' + i.v))}">
      <div class="lab" title="${esc(i.full || i.label)}">${esc(i.label)}</div>
      <div class="track"><div class="fill" style="width:${(i.v / max * 100).toFixed(1)}%"></div></div>
      <div class="val">${esc(i.text != null ? i.text : i.v)}</div></div>`).join('')}</div>`;
  }
  function pairbars(items) {
    return `<div class="legend"><span><i style="background:var(--series-1)"></i>Avg CIA %</span><span><i style="background:var(--series-2)"></i>Avg SEE %</span></div>
    <div class="hbars">${items.map(i => `<div class="hbar pair" data-tip="${esc(i.label)}: CIA ${fmt(i.a, 1)}% · SEE ${fmt(i.b, 1)}% · gap ${fmt(i.a - i.b, 1)} pts">
      <div class="lab" title="${esc(i.full)}">${esc(i.label)}</div>
      <div class="track"><div class="fill" style="width:${i.a}%"></div><div class="fill s2" style="width:${i.b}%"></div></div>
      <div class="val">${fmt(i.a - i.b, 1)}</div></div>`).join('')}</div>`;
  }
  function vbars(items) {
    const max = Math.max(1, ...items.map(i => i.v));
    return `<div class="vbars">${items.map(i => `<div class="vbar" data-tip="${esc(i.tip || (i.label + ': ' + i.v))}"><div class="num">${i.v}</div><div class="fill" style="height:${(i.v / max * 85).toFixed(1)}%"></div></div>`).join('')}</div>
      <div class="vlabels">${items.map(i => `<div>${esc(i.label)}</div>`).join('')}</div>`;
  }

  // ---------- dashboard components ----------
  // Concentric rings (one ring per metric, 0-100)
  function rings(items, size) {
    size = size || 190;
    const c = size / 2, w = 11, gap = 7;
    const arcs = items.map((it, i) => {
      const r = c - w / 2 - i * (w + gap) - 2, len = 2 * Math.PI * r, v = Math.max(0, Math.min(100, it.v || 0));
      return `<circle cx="${c}" cy="${c}" r="${r}" fill="none" style="stroke:var(--ring-bg)" stroke-width="${w}"/>
        <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${it.color}" stroke-width="${w}" stroke-linecap="round"
          stroke-dasharray="${(len * v / 100).toFixed(2)} ${len.toFixed(2)}" transform="rotate(-90 ${c} ${c})"><title>${esc(it.label)}: ${fmt(it.v, 1)}%</title></circle>`;
    }).join('');
    return `<div class="ring"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(items.map(i => i.label + ' ' + fmt(i.v, 1) + '%').join(', '))}">${arcs}</svg></div>`;
  }
  // Capsule columns with value bubbles
  function caps(items, wide) {
    const max = Math.max(1, ...items.map(i => i.v));
    return `<div class="caps${wide ? ' wide' : ''}">${items.map((it, i) => `<div class="cap ${it.cls || 'c' + Math.min(i, 4)}" data-tip="${esc(it.tip || it.label + ': ' + it.v)}" ${it.go ? `data-go="${esc(it.go)}" style="cursor:pointer"` : ''}>
      <div class="body" style="height:${Math.max(20, it.v / max * 88).toFixed(1)}%"><span class="bubble">${esc(it.text != null ? it.text : it.v)}</span></div><div class="cl">${esc(it.label)}</div></div>`).join('')}</div>`;
  }
  function dlist(items) {
    return `<div class="dlist">${items.map(it => `<div><i style="background:${it.color}"></i><b>${esc(it.v)}</b>${esc(it.label)}</div>`).join('')}</div>`;
  }
  // Topper / average / lowest pill rows on a 0-100 scale
  function pillRows(rows) {
    return `<div class="legend"><span><i style="background:#0f8a6c"></i>Topper</span><span><i style="background:#f6b48c"></i>Average</span><span><i style="background:#8fd9c2"></i>Lowest</span></div>
    ${rows.map(r => {
      const lo = Math.max(0, r.low), av = Math.max(lo, r.avg), tp = Math.max(av, r.top);
      const seg = (cls, a, b, v) => `<div class="pseg ${cls}" style="left:calc(${a}% + ${a ? 2 : 0}px);width:calc(${Math.max(b - a, 0)}% - ${a ? 2 : 0}px)">${fmt(v, 0)}</div>`;
      return `<div class="prow" data-tip="${esc(r.full || r.label)} · topper ${fmt(r.top, 0)} · average ${fmt(r.avg, 1)} · lowest ${fmt(r.low, 0)}" ${r.go ? `data-go="${esc(r.go)}" style="cursor:pointer"` : ''}>
        <div class="pl">${esc(r.label)}</div>
        <div class="ptrack">${seg('low', 0, lo, r.low)}${seg('avg', lo, av, r.avg)}${seg('top', av, tp, r.top)}</div></div>`;
    }).join('')}<div class="plabels"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>`;
  }
  const healthTag = h => `<span class="tag ${h}">${h}</span>`;
  function subjectCard(code) {
    const S = R.subjects[code], X = I.subjects[code];
    return `<div class="scard" data-go="subjects|sel|${esc(code)}">
      <div class="t"><b>${esc(subjName(code) || code)}</b>${healthTag(X.health)}</div>
      <div class="s">${subjName(code) ? esc(code) + ' · ' : ''}${esc(S.area)} · pass ${S.passPct.toFixed(1)}% · average ${fmt(X.stats.mean, 1)} / 100</div>
      <div class="ringwrap" style="gap:18px">${rings([{ label: 'Pass %', v: S.passPct, color: '#0f8a6c' }, { label: 'Average', v: X.stats.mean, color: '#f08a4b' }, { label: 'Performance index', v: X.pi, color: '#8fd0c0' }], 104)}
        <div class="dlist" style="border:0;padding:0;flex:1">
          <div><i style="background:#0f8a6c"></i><b>${S.passPct.toFixed(0)}%</b>Pass rate (${S.passed}/${S.appeared})</div>
          <div><i style="background:#f08a4b"></i><b>${fmt(X.stats.mean, 0)}</b>Average total</div>
          <div><i style="background:#8fd0c0"></i><b>${fmt(X.pi, 0)}</b>Performance index</div></div></div>
      ${X.flags.length ? `<div class="flags">⚑ ${esc(X.flags.join(' · '))}</div>` : ''}
      <div class="chips" style="margin-top:12px"><span class="chip static">◷ ${S.appeared} students</span><span class="chip static">◎ ${fmt(S.credits)} credits</span><span class="chip static">▲ Top ${fmt(S.max)}</span></div></div>`;
  }

  // Generic sortable table with export
  const tables = {};
  function table(id, cols, rows, opts) {
    opts = opts || {};
    const t = tables[id] = tables[id] || { sort: opts.sort || null, dir: opts.dir || 1 };
    t.cols = cols; t.rows = rows; t.opts = opts;
    return `<div class="tablebar"><span>${rows.length} ${opts.noun || 'rows'}</span>
      <span><button class="btn small" data-export="${id}" title="Only this table. For the full analysis use “Download analysis workbook”.">This table only (Excel)</button></span></div>
      <div class="tablewrap" id="tw-${id}">${tableBody(id)}</div>`;
  }
  function tableBody(id) {
    const t = tables[id];
    let rows = t.rows.slice();
    if (t.sort != null) {
      const c = t.cols.find(c => c.key === t.sort);
      if (c) {
        const get = c.sortv || c.get || (r => r[c.key]);
        rows.sort((a, b) => {
          const x = get(a), y = get(b);
          if (x == null || x === '') return 1; if (y == null || y === '') return -1;
          return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * t.dir;
        });
      }
    }
    t.view = rows;
    return `<table><thead><tr>${t.cols.map(c => `<th class="${c.num ? 'num' : ''}" data-sort="${id}|${esc(c.key)}">${esc(c.label)}${t.sort === c.key ? `<span class="ar">${t.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.map((r, i) => `<tr class="${t.opts.onRow ? 'click' : ''}" data-row="${id}|${i}">${t.cols.map(c => `<td class="${c.num ? 'num' : ''} ${c.wrap ? 'wrap' : ''}">${c.html ? c.html(r) : esc(fmt(c.get ? c.get(r) : r[c.key], c.dec))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${t.cols.length}" class="muted" style="text-align:center;padding:24px">No rows match these filters</td></tr>`}</tbody></table>`;
  }
  function exportTable(id) {
    const t = tables[id]; if (!t) return;
    const rows = (t.view || t.rows).map(r => Object.fromEntries(t.cols.filter(c => !c.noExport).map(c => [c.label, c.xv ? c.xv(r) : c.get ? c.get(r) : r[c.key]])));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), (t.opts.sheet || 'Data').slice(0, 31));
    XLSX.writeFile(wb, `${fileStem()} - ${t.opts.sheet || id}.xlsx`);
  }
  function fileStem() {
    const m = R && R.meta || {}, cur = resultList.find(r => r.id === currentId);
    const parts = [m.program, m.semester ? 'Sem ' + m.semester : '', m.examYear].filter(Boolean);
    return ['Result Analysis', ...(parts.length ? parts : [cur ? cur.title : ''])].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '-').slice(0, 120);
  }

  // filter controls
  function sel(view, key, label, options, all) {
    U(view); const cur = ui[view][key];
    return `<label>${esc(label)} <select data-f="${view}|${key}">${all !== false ? `<option value="">${all || 'All'}</option>` : ''}${options.map(o => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
    }).join('')}</select></label>`;
  }
  function search(view, key, ph) { U(view); return `<input type="search" placeholder="${esc(ph)}" data-f="${view}|${key}" value="${esc(ui[view][key] || '')}">`; }
  function U(v, d) { return ui[v] = ui[v] || Object.assign({}, d || {}); }
  const groups = () => [...new Set(R.students.map(s => s.group))].sort();
  const majors = () => [...new Set(R.students.map(s => s.major))].filter(x => x !== '-').sort();
  const codes = () => Object.keys(R.subjects).sort();
  const textMatch = (s, q) => !q || (s.usn + ' ' + s.name).toLowerCase().includes(q.toLowerCase());

  // ---------- views ----------
  // ---------- views ----------
  function views() {
    const v = ['#Results', ['results', 'Result sets']];
    if (canEdit()) v.push(['upload', 'Upload results']);
    v.push(['compare', 'Compare sets'], '#Analysis', ['overview', 'Overview'], ['insights', 'Research insights'], ['subjects', 'Subject-wise'], ['ciasee', 'CIA vs SEE'],
      '#Students', ['students', 'All students'], ['passed', 'Passed students'], ['failed', 'Failed students'], ['toppers', 'Toppers & ranks'], ['groups', 'Specialisation groups'],
      '#Exam office & reports', ['exam', 'Exam office'], ['faculty', 'Faculty report'], ['report', 'Official report'],
      '#Setup', ['check', 'Data check'], ['master', 'Subject names & rules']);
    if (isAdmin()) v.push(['users', 'Users & activity']);
    return v;
  }
  const NEEDS_DATA = new Set(['overview', 'insights', 'exam', 'faculty', 'report', 'students', 'passed', 'failed', 'subjects', 'toppers', 'groups', 'ciasee', 'check']);
  // ---------- icons, brand mark, opening animation ----------
  const STILL = window.matchMedia('(prefers-reduced-motion: reduce)');
  const BRAND = '<svg class="brandmark" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" aria-hidden="true"><path d="M5 20.5v-4M13 20.5v-9M21 20.5v-15"/></svg>';
  const ICONS = {
    results: 'M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z', upload: 'M12 16V4.5M7.5 9 12 4.5 16.5 9M4.5 15.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2',
    compare: 'M8 4.5v15M16 4.5v15M8 8H4.5M8 12H4.5M19.5 12H16M19.5 16H16', overview: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
    insights: 'M9.5 18.5h5M10 21h4M12 3.5a6 6 0 0 0-3.5 10.9c.6.5 1 1.1 1 1.9h5c0-.8.4-1.4 1-1.9A6 6 0 0 0 12 3.5z', subjects: 'M5 5.5A2 2 0 0 1 7 3.5h12v14H7a2 2 0 0 0-2 2zM5 19.5a1.5 1.5 0 0 0 1.5 1H19v-3',
    ciasee: 'M5 19.5v-7M10 19.5V8M15 19.5v-5M20 19.5V4.5', students: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.2.8 3.5 2.800 3.5 5.500',
    passed: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM8.500 12.200l2.400 2.400 4.600-5', failed: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM9.300 9.300l5.400 5.400M14.700 9.300l-5.400 5.400',
    toppers: 'M8 4.500h8V10a4 4 0 0 1-8 0zM8 6H4.500c0 3 1.300 4.500 3.700 4.700M16 6h3.500c0 3-1.300 4.500-3.700 4.700M12 14v3.500M8.500 20h7', groups: 'M12 4 3.500 8.500 12 13l8.500-4.500zM3.500 12.500 12 17l8.500-4.500M3.500 16.500 12 21l8.500-4.500',
    exam: 'M8 5H6a1.500 1.500 0 0 0-1.500 1.500v13A1.500 1.500 0 0 0 6 21h12a1.500 1.500 0 0 0 1.500-1.500v-13A1.500 1.500 0 0 0 18 5h-2M8.500 3.500h7v3h-7zM8.500 11.500h7M8.500 15.500h4.500', faculty: 'M12 5 2.500 9.500 12 14l9.500-4.500zM6.500 11.500v5c1.500 1.500 3.300 2.200 5.500 2.200s4-.7 5.500-2.200v-5',
    report: 'M6 3.500h8l4.500 4.500v12.500H6zM14 3.500V8h4.500M9 12.500h6M9 16h6', check: 'M12 3.500 5 6.200v5.300c0 4.300 2.900 7.300 7 9 4.100-1.700 7-4.700 7-9V6.200zM9 12l2.200 2.200L15.200 10',
    master: 'M4.500 7h9M17.500 7h2M4.500 12h2M10.500 12h9M4.500 17h7M15.500 17h4M15.500 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.500 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM13.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', users: 'M10 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3.500 20c0-3.600 2.900-6 6.500-6 1.300 0 2.500.3 3.500.9M18 14.500v6M15 17.500h6',
    pin: 'M4.500 5h15v14h-15zM9.500 5v14M13 12h4M15 10l2 2-2 2',
  };
  const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k] || ICONS.report}"/></svg>`;
  const nice = n => String(n || '').toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  const initials = n => { const w = String(n || '?').trim().split(/\s+/).filter(x => x.length > 1); const u = w.length ? w : [String(n || '?')]; return (u[0][0] + (u.length > 1 ? u[u.length - 1][0] : '')).toUpperCase(); };
  const avatar = (n, i) => `<span class="av a${i % 4}" aria-hidden="true">${esc(initials(n))}</span>`;
  // digits roll up to their value, then the plain text is put back
  function rollDigits(root) {
    if (STILL.matches) return;
    root.querySelectorAll('.tile .v,.bignum,[data-roll],.lcard .n').forEach(el => {
      const txt = el.textContent; if (el.children.length || !/\d/.test(txt) || txt.length > 9) return;
      el.setAttribute('aria-label', txt);
      el.innerHTML = [...txt].map(ch => /\d/.test(ch) ? `<span class="rl"><span data-d="${ch}">${'0123456789'.split('').map(d => `<i>${d}</i>`).join('')}</span></span>` : esc(ch)).join('');
      setTimeout(() => el.querySelectorAll('[data-d]').forEach((x, i) => { x.style.transitionDelay = i * 70 + 'ms'; x.style.transform = `translateY(-${x.dataset.d}em)`; }), 180);
      setTimeout(() => { if (el.isConnected) { el.textContent = txt; el.removeAttribute('aria-label'); } }, 1900);
    });
  }
  let lastShown = '', enterTimer = null;
  function enterPage() {   // only when a different page or result set opens, not while filtering
    const key = view + '|' + currentId, main = $('#main');
    if (key === lastShown) return;
    lastShown = key; main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); rollDigits(main);
    clearTimeout(enterTimer); enterTimer = setTimeout(() => main.classList.remove('enter'), 1900);
  }
  function splash() {
    if (STILL.matches || $('#splash')) return;
    const d = document.createElement('div'); d.id = 'splash'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = `<div>${BRAND}Result Analyzer</div>`; document.body.append(d);
    setTimeout(() => d.remove(), 1450);
  }
  function renderNav() {
    const c = { results: resultList.length };
    if (R) {
      c.students = R.students.length; c.passed = R.students.filter(s => s.pass).length; c.failed = R.students.length - c.passed;
      c.subjects = Object.keys(R.subjects).length; c.groups = groups().length;
      c.check = R.issues.length ? R.issues.length + ' ⚠' : '✓';
    }
    if (pending) c.upload = '1 new';
    const nav = $('#nav'), was = nav.querySelector('.mk'), from = was ? was.offsetTop : null, scroll = nav.scrollTop;
    nav.innerHTML = `<div class="logo">${BRAND}<b>Result Analyzer</b></div><span class="mk"></span>` + views().map(v => typeof v === 'string' ? `<div class="navh">${esc(v.slice(1))}</div>` :
      `<a href="#" class="${view === v[0] ? 'on' : ''}" ${view === v[0] ? 'aria-current="page"' : ''} data-view="${v[0]}">${icon(v[0])}<span class="lb">${esc(v[1])}</span>${c[v[0]] != null ? `<span class="cnt">${c[v[0]]}</span>` : ''}</a>`).join('')
      + `<button type="button" class="pin" data-pin>${icon('pin')}<span class="lb">${document.documentElement.dataset.nav === 'open' ? 'Collapse menu' : 'Keep menu open'}</span></button>`;
    nav.scrollTop = scroll;
    const cur = nav.querySelector('a.on');
    if (cur && nav.scrollWidth > nav.clientWidth + 4) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;   // phone: keep the current page in view
    const on = nav.querySelector('a.on'), mk = nav.querySelector('.mk');
    if (on) {
      mk.style.top = on.offsetTop + 'px'; mk.style.height = on.offsetHeight + 'px';
      if (from != null && from !== on.offsetTop && !STILL.matches && mk.animate) mk.animate([{ transform: `translateY(${from - on.offsetTop}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.25,.5,1)' });
    } else mk.style.display = 'none';
    const m = R && R.meta || {};
    $('#meta').textContent = R ? [m.institution, m.program, m.semester && 'Semester ' + m.semester, m.examType, m.examYear].filter(Boolean).join(' · ') + `  ·  ${R.students.length} students` : '';
  }
  function renderHeader() {
    const pick = $('#resultPick');
    pick.innerHTML = resultList.length
      ? resultList.map(r => `<option value="${r.id}" ${r.id === currentId ? 'selected' : ''}>${esc(r.title)}${r.batch ? ' · ' + esc(r.batch) : ''} (${r.students})</option>`).join('')
      : '<option value="">No results saved yet</option>';
    pick.disabled = !resultList.length;
    $('#btnUpload').hidden = !canEdit();
    $('#btnUser').textContent = me ? `${me.name} · ${ROLE_LABEL[me.role]}` : '';
  }
  function render() {
    if (!me) return;
    if (!V[view] || (view === 'upload' && !canEdit()) || (view === 'users' && !isAdmin())) view = 'results';
    renderNav();
    if (!R && NEEDS_DATA.has(view)) {
      $('#main').innerHTML = `<div class="empty"><h2>No result set open</h2><p>${resultList.length ? 'Choose one in <a href="#" data-view="results">Result sets</a> or from the list at the top.' : canEdit() ? 'Nothing has been uploaded yet. <a href="#" data-view="upload">Upload a result sheet</a> to begin.' : 'Nothing has been uploaded yet. Ask the exam cell to upload results.'}</p></div>`;
      return;
    }
    $('#main').innerHTML = V[view]();
    enterPage();
    if (V[view + 'After']) V[view + 'After']();
  }
  function go(v, filters) { view = v; if (filters) { U(v); Object.assign(ui[v], filters); } render(); window.scrollTo(0, 0); }

  const V = {};

  // ---------- extraction report (shared by Upload preview and Data check) ----------
  // What each kind of note means, why it happens and what the app did about it
  const ISSUE_INFO = {
    profile: { title: 'Student details missing (section, seat type, gender, UG course)', why: 'These details are not in result PDFs and are often left out of the Excel. They are needed for the Faculty-wise (section), Top 15 and group sheets of the analysis workbook.',
      warn: 'Nothing is blocked: results are analysed and saved as normal, and the missing details are simply left blank in the analysis workbook. To fill them, add the columns Section, Seat Type, Gender and UG Equivalent Course Type to the Excel (one row per student) and upload it again.' },
    total: { title: 'Total does not equal CIA + SEE', why: 'The Total printed in the file is different from CIA + SEE. This usually means a wrong formula or a typing mistake in that column of the file.',
      fix: '“Apply corrections” was chosen: the app used CIA + SEE as the total and recalculated the grade point and credit points from the handbook rules. Check them in the error report (green cells).',
      error: 'Nothing has been changed: the totals in the file are used as they are. Download the error report to see every wrong cell in red, and what a correction would change in green, then choose below.' },
    sgpafix: { title: 'SGPA / grade recalculated', why: 'The SGPA and grade printed for these students were worked out from the wrong totals above.', fix: 'The app recalculated SGPA (credit points ÷ credits) and the grade from the corrected grade points.' },
    gp: { title: 'Grade point does not match the total', why: 'The grade point in the file is not what the rule gives for that total (total ÷ 10, rounded up to the next 0.5).', warn: 'The file’s grade point was kept. Check the file, or the rule if your scheme is different.' },
    cp: { title: 'Credit points ≠ grade point × credits', why: 'Credit points should be grade point × credits.', warn: 'The file’s values were kept. Check that column in the file.' },
    sgpa: { title: 'SGPA in the file differs from the recalculated SGPA', why: 'SGPA = total credit points ÷ total credits; the file shows a different value.', warn: 'The file’s SGPA was kept. Check those students in the file.' },
    grade: { title: 'Grade does not match the SGPA', why: 'The overall grade in the file is not the one the handbook gives for that SGPA.', warn: 'The file’s grade was kept.' },
    sgpafail: { title: 'SGPA shown for a student who failed a subject', why: 'Students with a failed subject normally have no SGPA until they clear it.', warn: 'The student is counted as failed and the SGPA is ignored.' },
    totalcp: { title: 'Total credit points do not add up', why: 'The student’s total credit points in the file differ from the sum of the subjects.', warn: 'Subject values were used. Check the total column in the file.' },
    sheetfail: { title: 'File gives grade point 0 though the marks pass', why: 'CIA and SEE meet the pass marks, but the file shows grade point 0 (fail).', warn: 'Counted as fail, as in the file. Check whether a pass rule (for example the CIA minimum) is different for this subject.' },
    sheetpass: { title: 'File gives a grade point though the rules say fail', why: 'The marks are below a pass mark, but the file shows a grade point above 0.', warn: 'Counted as fail by the rules. Check the subject’s maximum marks and pass rules.' },
    max: { title: 'Marks above the maximum', why: 'A CIA or SEE mark is higher than the maximum set for the subject.', warn: 'Set the correct maximum for that subject in Subject names & rules.' },
    missing: { title: 'CIA or Total missing', why: 'No CIA or Total could be read for these subject entries; the cell may be empty or in an unexpected place.', error: 'These entries are left out of pass/fail counts. Check them in the file before saving.' },
    gaps: { title: 'Serial numbers missing', why: 'Some serial numbers do not appear, so whole student rows may not have been read.', error: 'Check that every page / row of the file is included.' },
    dup: { title: 'Same student appears more than once', why: 'The same USN appears in two rows.', warn: 'Both rows were kept. Remove the extra row in the file if it is a copy.' },
    usn: { title: 'USN not found', why: 'A student row without a USN.', error: 'Check that row in the file.' },
    name: { title: 'Name not found', why: 'A student row without a name.', warn: 'The marks were read; only the name is blank.' },
    conflict: { title: 'Two sheets disagree about a mark', why: 'The same student appears in two sheets (or files) with different values.', warn: 'The value from the first sheet was kept.' },
    twovalues: { title: 'Two values in one place', why: 'Two numbers were found where one mark should be.', warn: 'The first value was kept. Check this entry in the file.' },
    twice: { title: 'Subject appears twice in a row', why: 'The same subject code is in two groups of the same student row.', warn: 'The first group was kept.' },
  };
  const KIND_ORDER = { error: 0, fix: 1, warn: 2 };
  function issueGroups(X) {
    const g = {};
    for (const i of X.issues) {
      const k = (i.kind || 'other') + '|' + i.type;
      const x = g[k] = g[k] || { kind: i.kind || 'other', type: i.type, n: 0, usns: new Set(), codes: new Set(), sample: i, msgs: [] };
      x.n++; if (x.msgs.length < 6) x.msgs.push(i.msg); if (i.usn) x.usns.add(i.usn); if (i.code) x.codes.add(i.code);
    }
    return Object.values(g).sort((a, b) => KIND_ORDER[a.type] - KIND_ORDER[b.type] || b.n - a.n);
  }
  const issueTitle = i => (ISSUE_INFO[i.kind] || {}).title || 'Other note';
  function report(X) {
    const c = X.completeness;
    const ok = (good, text) => `<div class="check"><div class="ic ${good === true ? 'good' : good === 'warn' ? 'warn' : good === 'fix' ? 'fix' : 'bad'}">${good === true ? '✓' : good === 'fix' ? '↻' : '!'}</div><div>${text}</div></div>`;
    const groups = issueGroups(X).filter(x => x.kind !== 'missing' && x.kind !== 'gaps');
    return `${ok(true, `<b>${X.files.map(f => esc(f.name) + (f.pages ? ` (${f.pages} pages)` : '') + ` – ${esc(f.layout)}`).join(', ') || 'Saved data'}</b>`)}
      ${ok(true, `<b>${c.students}</b> students and <b>${c.entries}</b> subject entries read, across <b>${Object.keys(X.subjects).length}</b> subject codes`)}
      ${c.maxSno ? ok(c.gaps.length ? false : true, c.gaps.length ? `Serial numbers missing: ${c.gaps.join(', ')} <div class="why">${ISSUE_INFO.gaps.why} ${ISSUE_INFO.gaps.error}</div>` : `Serial numbers 1 – ${c.maxSno} all present, none skipped`) : ok(true, 'No serial-number column in this file – each USN counted once')}
      ${ok(c.missing ? false : true, c.missing ? `${c.missing} entries have a missing CIA or Total <div class="why">${ISSUE_INFO.missing.why} ${ISSUE_INFO.missing.error}</div>` : 'Every subject entry has its CIA and Total (blank SEE = absent)')}
      ${groups.length ? groups.map(x => { const info = ISSUE_INFO[x.kind] || {};
        const codes = [...x.codes].sort(), who = !x.usns.size && !codes.length ? 'whole file' : `${x.usns.size} student${x.usns.size === 1 ? '' : 's'}` + (codes.length ? ` · subject${codes.length === 1 ? '' : 's'} ${codes.slice(0, 8).join(', ')}${codes.length > 8 ? ` +${codes.length - 8} more` : ''}` : '');
        return ok(x.type === 'error' ? false : x.type === 'fix' ? 'fix' : 'warn', `<b>${x.n} × ${esc(info.title || 'Other note')}</b> <span class="muted">(${esc(who)})</span>
          <div class="why"><b>Why:</b> ${esc(info.why || x.sample.msg)}${info[x.type] ? ` <b>${x.type === 'fix' ? 'What the app did:' : 'What happens:'}</b> ${esc(info[x.type])}` : ''}<br><span class="muted">${!x.usns.size ? x.msgs.map(esc).join('<br>') : `Example: ${esc(x.sample.usn || '')} ${esc(x.sample.code || '')} – ${esc(x.sample.msg)}`}</span></div>`); }).join('')
        : ok(true, 'Every printed Total, Grade Point, Credit Point, SGPA and Grade matches the pass rules (CIA ≥ ' + rules.ciaMinPct + '%, SEE ≥ ' + rules.seeMinPct + '%)')}`;
  }
  function issuesTable(X, id) {
    return table(id, [
      { key: 'type', label: 'Type', get: r => r.type, html: r => r.type === 'error' ? '<span class="pill bad">! Problem</span>' : r.type === 'fix' ? '<span class="pill blue">↻ Corrected</span>' : '<span class="pill warn">! Check</span>', xv: r => ({ error: 'Problem', fix: 'Corrected', warn: 'Check' })[r.type] },
      { key: 'kind', label: 'What', get: r => issueTitle(r) },
      { key: 'usn', label: 'USN' }, { key: 'code', label: 'Subject' }, { key: 'msg', label: 'Details', wrap: true }], X.issues, { noun: 'notes', sheet: 'Data check', sort: 'type', dir: 1 });
  }

  // ---------- fill missing student details (section, seat type, gender, UG course) from other Excel / PDF files ----------
  let fill = null;   // preview waiting for "Apply"
  const DET = { section: 'Section', seat: 'Seat type', gender: 'Gender', ug: 'UG course', major: 'Major specialisation', minor: 'Minor specialisation' };
  const BASIC = ['section', 'seat', 'gender', 'ug'];
  const usnKey = v => String(v || '').toUpperCase().replace(/\s+/g, '').replace(/O(?=\d)/g, '0');   // P18FW23MO15026 (letter O) = P18FW23M015026
  const nameKey = v => String(v || '').toUpperCase().replace(/[^A-Z ]+/g, ' ').trim().replace(/\s+/g, ' ');
  const nameSorted = v => nameKey(v).split(' ').filter(Boolean).sort().join(' ');
  function planFill(students, rows) {
    const byU = new Map(students.map(s => [usnKey(s.usn), s]));
    const index = f => { const m = new Map(); for (const s of students) { const k = f(s.name); if (k) m.set(k, m.has(k) ? null : s); } return m; };   // null = two students share the name
    const byN = index(nameKey), byNs = index(nameSorted);
    const fills = new Map(), conflicts = [], unmatched = [], viaUsn = new Set(), viaName = new Set();
    for (const r of rows) {
      let s = r.usn ? byU.get(usnKey(r.usn)) : null;
      if (s) viaUsn.add(s.usn);
      else { s = byN.get(nameKey(r.name)) || byNs.get(nameSorted(r.name)); if (s) viaName.add(s.usn); }
      if (!s) { unmatched.push(r); continue; }
      const f = fills.get(s.usn) || {};
      for (const k in DET) {
        const v = r[k]; if (!v) continue;
        const have = s[k] || f[k];
        if (!have) f[k] = v;
        else if (have.toUpperCase() !== v.toUpperCase()) conflicts.push({ s, k, label: DET[k], have, v, file: r.file });
      }
      if (r.batches) for (const [a, b] of Object.entries(r.batches)) {
        const have = (s.batches && s.batches[a]) || (f.batches && f.batches[a]);
        if (!have) { f.batches = f.batches || {}; f.batches[a] = b; }
        else if (have !== b) conflicts.push({ s, k: 'batch', label: a + ' batch', have, v: b, file: r.file });
      }
      if (Object.keys(f).length) fills.set(s.usn, f);
    }
    viaUsn.forEach(u => viaName.delete(u));
    const batchCount = {}; for (const [u, f] of fills) for (const [a, b] of Object.entries(f.batches || {})) { const k = a + '|' + b; batchCount[k] = (batchCount[k] || 0) + 1; }
    const count = Object.fromEntries(Object.keys(DET).map(k => [k, [...fills.values()].filter(f => f[k]).length]));
    const still = Object.fromEntries(Object.keys(DET).map(k => [k, students.filter(s => !s[k] && !(fills.get(s.usn) || {})[k])]));
    const nb = [...fills.values()].reduce((a, f) => a + Object.keys(f.batches || {}).length, 0);
    return { fills, count, conflicts, unmatched, viaUsn: viaUsn.size, viaName: viaName.size, still, batchCount, total: Object.values(count).reduce((a, b) => a + b, 0) + nb };
  }
  async function readDetailFiles(files) {
    const rows = [], info = [];
    for (const f of files) {
      const buf = await f.arrayBuffer(); let got = [];
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') got = P.detailTokens((await P.pdfTokens(window.pdfjsLib, new Uint8Array(buf))).tokens);
      else { const wb = XLSX.read(buf, { type: 'array' });
        for (const sn of wb.SheetNames) { const b = P.sheetBatch(sn); for (const r of P.detailRows(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: false }))) { r.sheet = sn; r.sb = b; got.push(r); } } }
      got.forEach(r => r.file = f.name); rows.push(...got); info.push({ name: f.name, rows: got.length });
    }
    // specialisation batches from sheet names: "Fin (A)" -> Finance A. An area with lettered sheets uses them ("All Finance" is then only a check);
    // an area with a single sheet (HR, All BA) is one batch.
    const lettered = new Set(rows.filter(r => r.sb && r.sb.letter).map(r => r.sb.area));
    for (const r of rows) if (r.sb) {
      if (r.sb.letter) r.batches = { [r.sb.area]: r.sb.letter };
      else if (!lettered.has(r.sb.area)) r.batches = { [r.sb.area]: 'All' };
    }
    const notes = [];
    for (const area of lettered) {   // "All Finance" vs Fin (A) + Fin (B)
      const inAll = new Set(rows.filter(r => r.sb && r.sb.area === area && !r.sb.letter && r.usn).map(r => usnKey(r.usn)));
      const inB = new Set(rows.filter(r => r.sb && r.sb.area === area && r.sb.letter && r.usn).map(r => usnKey(r.usn)));
      if (!inAll.size) continue;
      const a = [...inAll].filter(u => !inB.has(u)), b = [...inB].filter(u => !inAll.has(u));
      if (a.length) notes.push(`${a.length} student(s) in the full ${area} list but in no ${area} batch sheet: ${a.join(', ')}`);
      if (b.length) notes.push(`${b.length} student(s) in a ${area} batch sheet but not in the full ${area} list: ${b.join(', ')}`);
    }
    const typos = [...new Set(rows.filter(r => r.usn && /O(?=\d)/.test(r.usn)).map(r => `${r.usn} (${r.sheet || r.file})`))];
    if (typos.length) notes.push(`${typos.length} register number(s) written with the letter O instead of zero (matched anyway – please correct the sheet): ${typos.slice(0, 10).join(', ')}${typos.length > 10 ? ` and ${typos.length - 10} more` : ''}`);
    return { rows, info, notes };
  }
  async function previewFill(files) {
    if (!files.length || !dataset) return;
    try {
      toast('Reading ' + files.map(f => f.name).join(', ') + '…');
      const { rows, info, notes } = await readDetailFiles(files);
      fill = Object.assign(planFill(dataset.students, rows), { info, notes, files: files.map(f => f.name) });
      render(); const c = $('#fillCard'); if (c) c.scrollIntoView({ block: 'start' });
    } catch (e) { showErr(e); }
  }
  function fillCard() {
    const S = dataset.students, miss = BASIC.map(k => [k, S.filter(s => !s[k]).length]);
    const areasNow = {}; for (const s of S) for (const [a, b] of Object.entries(s.batches || {})) (areasNow[a] = areasNow[a] || {})[b] = (areasNow[a][b] || 0) + 1;
    let h = `<div class="card" id="fillCard"><div class="cardh"><h3>Fill missing student details</h3>${canEdit() ? '<button class="btn primary" id="btnFill">⬆ Upload Excel / PDF with details</button>' : ''}</div>
      <p class="sub" style="margin-top:4px">Drop one or more Excel or PDF files that list students with Section, Seat Type, Gender or UG course (for example the office master sheet). Each row is matched to a student by Register No, or by name when there is no Register No. Only blank details are filled – nothing already there is changed, and you see everything before it is saved.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${miss.map(([k, n]) => n ? `<span class="pill warn">${DET[k]}: ${n} of ${S.length} missing</span>` : `<span class="pill good">${DET[k]}: complete ✓</span>`).join('')}
        ${Object.keys(areasNow).length ? Object.entries(areasNow).map(([a, m]) => `<span class="pill blue">${esc(a)}: ${Object.entries(m).sort().map(([b, n]) => (b === 'All' ? 'one batch' : b) + ' ' + n).join(', ')}</span>`).join('') : '<span class="pill neutral">Specialisation batches: not uploaded</span>'}</div>
      <p class="muted" style="margin:0 0 6px">For specialisation batches, upload the specialisation list: each sheet named like “Fin (A)”, “Mkg (B)”, “HR” or “All BA” becomes a batch. Core subjects keep the class section; electives use the batch (see Subject names & rules → Faculty by section).</p>
      <input type="file" id="fileDet" multiple accept=".xlsx,.xls,.csv,.pdf" hidden>
      ${canEdit() && !fill ? '<div class="drop" id="dropDet" style="padding:18px"><div class="big" style="font-size:15px">Drop Excel / PDF files here, or click to choose</div></div>' : ''}`;
    if (fill) {
      const F = fill, list = (a, f) => a.slice(0, 40).map(f).join('') + (a.length > 40 ? `<li class="muted">… and ${a.length - 40} more</li>` : '');
      h += `<div class="note" style="margin-top:10px">
        <b>Read ${F.info.map(i => `${esc(i.name)} (${i.rows} rows with details)`).join(', ')}.</b><br>
        Matched <b>${F.viaUsn + F.viaName}</b> of ${S.length} students – ${F.viaUsn} by Register No${F.viaName ? `, <b>${F.viaName} by name</b> (check these)` : ''}.<br>
        ${F.total ? `Will fill: ${Object.keys(DET).filter(k => F.count[k]).map(k => `<b>${DET[k]}</b> for ${F.count[k]}`).join(', ')}${Object.keys(F.batchCount).length ? `${Object.keys(DET).some(k => F.count[k]) ? ', and ' : ''}<b>specialisation batches</b>: ${Object.entries(F.batchCount).sort().map(([k, n]) => { const [a, b] = k.split('|'); return `${esc(a)} ${b === 'All' ? '(one batch)' : b} – ${n}`; }).join(' · ')}` : ''}.` : '<b>Nothing new to fill</b> – these details are already there or the files have none for these students.'}<br>
        After this: ${BASIC.map(k => F.still[k].length ? `<span class="pill warn">${DET[k]}: ${F.still[k].length} still missing</span>` : `<span class="pill good">${DET[k]} complete ✓</span>`).join(' ')}
      </div>
      ${F.notes && F.notes.length ? `<div class="note" style="margin-top:8px;border-color:rgba(230,170,40,.6)"><b>Points to check in the file(s)</b> (nothing is stopped):<ul style="margin:4px 0 0">${F.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
      ${F.unmatched.length ? `<details style="margin-top:8px"><summary><b>${F.unmatched.length} row(s) in the files did not match any student</b> (left out)</summary><ul>${list(F.unmatched, r => `<li>${esc(r.usn || '–')} · ${esc(r.name || '–')} <span class="muted">(${esc(r.file)})</span></li>`)}</ul></details>` : ''}
      ${F.conflicts.length ? `<details style="margin-top:8px"><summary><b>${F.conflicts.length} detail(s) differ from what is already there</b> – the current value is kept</summary><ul>${list(F.conflicts, c => `<li>${esc(c.s.usn)} ${esc(c.s.name)} · ${esc(c.label)}: kept “${esc(c.have)}”, file says “${esc(c.v)}” <span class="muted">(${esc(c.file)})</span></li>`)}</ul></details>` : ''}
      ${BASIC.some(k => F.still[k].length) ? `<details style="margin-top:8px"><summary>Students still missing a detail after this</summary><ul>${list(S.filter(s => BASIC.some(k => F.still[k].includes(s))), s => `<li>${esc(s.usn)} ${esc(s.name)} – ${BASIC.filter(k => F.still[k].includes(s)).map(k => DET[k]).join(', ')}</li>`)}</ul></details>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px">${F.total ? `<button class="btn primary" id="btnFillApply">Apply and save (${F.total} values)</button>` : ''}<button class="btn" id="btnFillMore">Add another file</button><button class="btn" id="btnFillCancel">Cancel</button></div>`;
    }
    return h + '</div>';
  }
  V.checkAfter = function () {
    const inp = $('#fileDet'); if (!inp) return;
    const pick = () => inp.click();
    const add = fs => { const all = (fill && fill.picked ? fill.picked : []).concat(fs); previewFill(all).then(() => { if (fill) fill.picked = all; }); };   // several files add up
    inp.onchange = e => { const fs = [...e.target.files]; e.target.value = ''; add(fs); };
    if ($('#btnFill')) $('#btnFill').onclick = pick;
    if ($('#btnFillMore')) $('#btnFillMore').onclick = pick;
    if ($('#btnFillCancel')) $('#btnFillCancel').onclick = () => { fill = null; render(); };
    const card = $('#fillCard'), d = $('#dropDet');
    if (d) d.onclick = pick;
    if (card && canEdit()) {
      card.ondragover = e => { e.preventDefault(); card.classList.add('over'); };
      card.ondragleave = () => card.classList.remove('over');
      card.ondrop = e => { e.preventDefault(); card.classList.remove('over'); add([...e.dataTransfer.files]); };
    }
    if ($('#btnFillApply')) $('#btnFillApply').onclick = async () => {
      const b = $('#btnFillApply'); b.disabled = true; b.textContent = 'Saving…';
      try {
        const r = await api('POST', `/api/results/${currentId}/details`, { details: Object.fromEntries(fill.fills), files: fill.files });
        fill = null; await openResult(currentId); toast(`Filled ${r.filled} missing detail(s). The analysis workbook now includes them.`);
      } catch (e) { b.disabled = false; b.textContent = 'Apply and save'; showErr(e); }
    };
  };

  V.check = function () {
    const cur = resultList.find(r => r.id === currentId);
    let h = `<h2>Data check</h2><p class="sub">${cur ? `${esc(cur.title)} · uploaded by ${esc(cur.uploadedBy || '–')} on ${when(cur.uploadedAt)}` : ''}</p>${fillCard()}
      <div class="card"><div class="cardh"><h3>Extraction report</h3><span style="display:flex;gap:8px"><button class="btn primary" data-dlwb>⬇ Download analysis workbook</button><button class="btn" data-errrep="current">⬇ Download error report (Excel)</button></span></div>${report(R)}
      ${dataset && dataset.totalPolicy === 'calc' ? '<p class="note" style="margin-top:12px">“Apply corrections” was chosen when this result set was saved: wrong totals were replaced with CIA + SEE (marked ↻). The error report shows the old and new values.</p>' : ''}</div>`;
    if (R.issues.length) h += `<div class="card"><h3>Cross-check notes</h3>${issuesTable(R, 'issues')}</div>`;
    h += `<div class="card"><h3>Every extracted mark</h3><p class="sub">Compare any row with the original file. Search by USN, name or subject code.</p>
      <div class="filters">${search('upload', 'q', 'Search USN, name or code…')}</div>${rawTable()}</div>`;
    return h;
  };
  function rawTable() {
    U('upload');
    const q = (ui.upload.q || '').toLowerCase();
    const rows = [];
    for (const s of R.students) for (const m of s.marks) {
      if (q && !(s.usn + ' ' + s.name + ' ' + m.code).toLowerCase().includes(q)) continue;
      rows.push({ s, m });
    }
    return table('raw', [
      { key: 'sno', label: 'S.No', num: 1, get: r => r.s.sno }, { key: 'usn', label: 'USN', get: r => r.s.usn }, { key: 'name', label: 'Name', get: r => r.s.name },
      { key: 'code', label: 'Subject', get: r => r.m.code }, { key: 'cia', label: 'CIA', num: 1, get: r => r.m.cia }, { key: 'see', label: 'SEE', num: 1, get: r => r.m.see },
      { key: 'total', label: 'Total', num: 1, get: r => r.m.total, html: r => r.m.fixed ? `<span class="pill blue" data-tip="Corrected: the file says ${r.m.fixed.total}, CIA + SEE = ${r.m.total}">↻ ${fmt(r.m.total)}</span>` : fmt(r.m.total) },
      { key: 'sheetTotal', label: 'Total in file', num: 1, get: r => r.m.fixed ? r.m.fixed.total : r.m.total }, { key: 'gp', label: 'Grade pt', num: 1, get: r => r.m.gp }, { key: 'cr', label: 'Credits', num: 1, get: r => r.m.cr },
      { key: 'cp', label: 'Credit pts', num: 1, get: r => r.m.cp }, { key: 'st', label: 'Status', html: r => statusPill(r.m), xv: r => A.REASON[r.m.status] },
    ], rows, { noun: 'entries', sheet: 'All marks' });
  }

  V.upload = function () {
    let h = `<h2>Upload results</h2><p class="sub">PDF result sheets or Excel/CSV files. Several files at once are merged (for example one file per section). Files are read in this browser; you check the extraction report, then save it so everyone can see it.</p>
    <div class="drop" id="drop"><div class="big">Drop PDF / Excel files here, or click to choose</div>
    <div class="muted">Supported: result-sheet PDF (like the provisional result sheet), Excel in result-sheet layout, one row per student (columns per subject), or one row per student per subject</div>
    <div class="progress" id="prog"><div></div></div><div id="progText" class="muted" style="margin-top:8px"></div></div>`;
    if (pending) {
      const PR = A.analyze(pending, master, rules), m = pending.meta || {};
      const fname = (pending.files[0] || {}).name || '';
      const bm = fname.match(/(20\d{2})\s*[-–]\s*(\d{2,4})\s*batch/i);
      const title = [m.program, m.semester && 'Sem ' + m.semester, m.examType && /supplementary/i.test(m.examType) ? 'Supplementary' : '', m.examYear].filter(Boolean).join(' · ') || fname.replace(/\.[^.]+$/, '');
      const dup = resultList.find(r => r.title === title);
      const totalIssues = PR.issues.filter(i => i.kind === 'total').length, serious = PR.issues.filter(i => i.type === 'error' || i.type === 'fix').length;
      const needChoice = totalIssues && !pending.totalPolicy;
      let preview = '';
      if (totalIssues) { const RC = A.analyze(Object.assign({}, pending, { totalPolicy: 'calc' }), master, rules);
        const fx = RC.issues.filter(i => i.kind === 'total' && i.type === 'fix'), sf = RC.issues.filter(i => i.kind === 'sgpafix');
        preview = `${fx.length} totals, ${fx.filter(i => /grade point/.test(i.msg)).length} grade points and ${sf.length} students’ SGPA ${sf.filter(i => /grade /.test(i.msg)).length ? `(${sf.filter(i => /, grade /.test(i.msg)).length} with a different grade)` : ''} would change.`; }
      h += `<div class="card" style="margin-top:16px"><h3>Check before saving</h3>${report(PR)}
        ${PR.issues.length ? `<div style="margin:12px 0 4px"><button class="btn" data-errrep="pending">⬇ Download error report (Excel): problems in red, corrections in green</button></div>` : ''}
        ${totalIssues ? `<div class="note" style="margin-top:12px"><b>${totalIssues} totals in this file do not equal CIA + SEE.</b> Nothing is changed unless you choose to. If you apply corrections, ${preview} Check them in the error report first.
          <div class="seg" style="margin-top:8px"><button class="${pending.totalPolicy === 'sheet' ? 'on' : ''}" data-policy="sheet">Keep the file as it is (no changes)</button><button class="${pending.totalPolicy === 'calc' ? 'on' : ''}" data-policy="calc">Apply corrections: use CIA + SEE and recalculate</button></div>
          ${needChoice ? '<div class="warnline" style="margin-top:8px">Choose one of the two options to continue.</div>' : `<div class="muted" style="margin-top:6px">Chosen: ${pending.totalPolicy === 'calc' ? 'corrections will be applied and saved with the result set.' : 'the file will be saved exactly as it is; the wrong totals stay marked as problems.'}</div>`}</div>` : ''}
        ${PR.issues.length ? `<details style="margin-top:8px" ${serious ? 'open' : ''}><summary>Show all ${PR.issues.length} notes, one per student / subject</summary>${issuesTable(PR, 'pendingIssues')}</details>` : ''}
        ${serious ? `<label class="ack"><input type="checkbox" id="ack"> I have checked the ${serious} problem${pending.totalPolicy === 'calc' ? ' / corrected' : ''} entries above against the original result sheet (the error report shows each one).</label>` : ''}
        <div class="savebar"><label>Title <input id="saveTitle" class="inl" value="${esc(title)}"></label>
        <label>Batch <input id="saveBatch" class="inl n wide" value="${esc(bm ? bm[1] + '-' + bm[2] : '')}" placeholder="e.g. 2024-26"></label>
        <button class="btn primary" id="btnSave" ${serious || needChoice ? 'disabled title="Choose an option and tick the check box above first"' : ''}>Save for everyone</button><button class="btn" id="btnDiscard">Discard</button></div>
        ${dup ? `<p class="warnline">A result set called “${esc(title)}” already exists. Saving adds a second copy – delete the old one in Result sets if this replaces it.</p>` : ''}</div>`;
    }
    return h;
  };
  V.uploadAfter = function () {
    const d = $('#drop'); if (!d) return;
    d.onclick = () => $('#file').click();
    d.ondragover = e => { e.preventDefault(); d.classList.add('over'); };
    d.ondragleave = () => d.classList.remove('over');
    d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); handleFiles([...e.dataTransfer.files]); };
    const s = $('#btnSave');
    if (s) s.onclick = async () => {
      s.disabled = true; s.textContent = 'Saving…';
      try {
        const r = await api('POST', '/api/results', { title: $('#saveTitle').value, batch: $('#saveBatch').value, dataset: pending });
        pending = null; resultList = await api('GET', '/api/results');
        await openResult(r.id); toast('Saved. Everyone can now see these results.');
      } catch (e) { showErr(e); s.disabled = false; s.textContent = 'Save for everyone'; }
    };
    const x = $('#btnDiscard'); if (x) x.onclick = () => { pending = null; render(); };
    const needChoice = !!document.querySelector('[data-policy]') && pending && !pending.totalPolicy;
    const ack = $('#ack'); if (ack && s) ack.onchange = () => { s.disabled = !ack.checked || needChoice; s.title = s.disabled ? 'Choose an option and tick the check box above first' : ''; };
    document.querySelectorAll('[data-policy]').forEach(b => b.onclick = () => { if (!pending) return; pending.totalPolicy = b.dataset.policy; render(); });
  };

  V.results = function () {
    return `<h2>Result sets</h2><p class="sub">Every uploaded result sheet is kept here. Click one to open it; all screens then show that result set.</p>
    ${table('resultSets', [
      { key: 'open', label: '', noExport: 1, html: r => (r.id === currentId ? '<span class="pill good">Open</span> ' : '') + (canEdit() ? `<button class="btn small" data-act="rename|${r.id}">Rename</button> <button class="btn small danger" data-act="delete|${r.id}">Delete</button>` : '') },
      { key: 'title', label: 'Title' }, { key: 'batch', label: 'Batch' }, { key: 'program', label: 'Program' }, { key: 'semester', label: 'Sem' },
      { key: 'examYear', label: 'Exam' }, { key: 'students', label: 'Students', num: 1 }, { key: 'uploadedBy', label: 'Uploaded by' },
      { key: 'uploadedAt', label: 'Uploaded on', get: r => when(r.uploadedAt), sortv: r => r.uploadedAt },
    ], resultList, { noun: 'result sets', sheet: 'Result sets', onRow: r => openResult(r.id).catch(showErr) })}`;
  };

  V.users = function () {
    return `<h2>Users & activity</h2>
    <div class="card"><h3>Add a user</h3><p class="sub"><b>Admin</b>: everything, including users. <b>Exam cell</b>: upload and delete results, edit subject names and rules. <b>Viewer</b>: view and export only. New users must change the temporary password at first sign-in.</p>
      <form class="filters" id="addUser" autocomplete="off">
        <input id="nuName" placeholder="Full name" required>
        <input id="nuUser" placeholder="Username" required pattern="[A-Za-z0-9._\\-]{3,50}">
        <select id="nuRole"><option value="viewer">Viewer</option><option value="exam">Exam cell</option><option value="admin">Admin</option></select>
        <input id="nuPass" placeholder="Temporary password" value="${tempPassword()}" required>
        <button class="btn primary" type="submit">Add user</button></form></div>
    <div class="card"><h3>Users</h3><div id="userList" class="muted">Loading…</div></div>
    <div class="card"><h3>Activity log</h3><p class="sub">Sign-ins, uploads, deletions and changes (latest 500).</p><div id="auditList" class="muted">Loading…</div></div>`;
  };
  V.usersAfter = async function () {
    $('#addUser').onsubmit = async e => {
      e.preventDefault();
      const body = { name: $('#nuName').value, username: $('#nuUser').value, role: $('#nuRole').value, password: $('#nuPass').value };
      try {
        await api('POST', '/api/users', body);
        openInfo('User added', `<p>Give these sign-in details to <b>${esc(body.name)}</b>. They will be asked to choose their own password.</p>
          <div class="kv"><div><span>Address</span><b>${esc(location.origin)}</b></div><div><span>Username</span><b>${esc(body.username)}</b></div><div><span>Temporary password</span><b>${esc(body.password)}</b></div></div>`);
        render();
      } catch (err) { showErr(err); }
    };
    try {
      const [users, log] = await Promise.all([api('GET', '/api/users'), api('GET', '/api/audit')]);
      if (view !== 'users') return;
      $('#userList').outerHTML = `<div>${table('users', [
        { key: 'name', label: 'Name' }, { key: 'username', label: 'Username' },
        { key: 'role', label: 'Role', xv: u => ROLE_LABEL[u.role], html: u => `<select class="inl" data-urole="${u.id}" ${u.id === me.id ? 'disabled title="You cannot change your own role"' : ''}>${['admin', 'exam', 'viewer'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select>` },
        { key: 'active', label: 'Status', xv: u => u.active ? 'Active' : 'Disabled', html: u => (u.active ? '<span class="pill good">✓ Active</span>' : '<span class="pill neutral">Disabled</span>') + (u.mustChange ? ' <span class="pill warn">Temp password</span>' : '') },
        { key: 'lastLogin', label: 'Last sign-in', get: u => when(u.lastLogin), sortv: u => u.lastLogin || '' },
        { key: 'act', label: '', noExport: 1, html: u => u.id === me.id ? '<span class="muted">This is you</span>' :
          `<button class="btn small" data-act="reset|${u.id}">Reset password</button> <button class="btn small" data-act="${u.active ? 'disable' : 'enable'}|${u.id}">${u.active ? 'Disable' : 'Enable'}</button> <button class="btn small danger" data-act="deluser|${u.id}">Delete</button>` },
      ], users, { noun: 'users', sheet: 'Users' })}</div>`;
      ui.usersById = Object.fromEntries(users.map(u => [u.id, u]));
      $('#auditList').outerHTML = `<div>${table('audit', [
        { key: 'at', label: 'When', get: a => when(a.at), sortv: a => a.at }, { key: 'username', label: 'User' }, { key: 'action', label: 'Action' },
        { key: 'detail', label: 'Detail', wrap: true }, { key: 'ip', label: 'From' }], log, { noun: 'events', sheet: 'Activity log' })}</div>`;
    } catch (e) { showErr(e); }
  };

  async function doAction(spec) {
    const [act, idStr] = spec.split('|'); const id = +idStr;
    try {
      if (act === 'rename' || act === 'delete') {
        const r = resultList.find(x => x.id === id); if (!r) return;
        if (act === 'rename') {
          const title = prompt('Title for this result set:', r.title); if (title == null || !title.trim()) return;
          const batch = prompt('Batch (optional):', r.batch || ''); if (batch == null) return;
          await api('PATCH', '/api/results/' + id, { title, batch }); toast('Renamed');
        } else {
          if (!confirm(`Delete “${r.title}” (${r.students} students) for everyone? This cannot be undone.`)) return;
          await api('DELETE', '/api/results/' + id); toast('Deleted');
          if (id === currentId) { currentId = null; dataset = null; reanalyze(); }
        }
        resultList = await api('GET', '/api/results'); renderHeader(); render();
      } else {
        const u = (ui.usersById || {})[id]; if (!u) return;
        if (act === 'reset') {
          const pw = tempPassword();
          if (!confirm(`Reset the password for ${u.name}? They will be signed out and must choose a new password.`)) return;
          await api('PATCH', '/api/users/' + id, { password: pw });
          openInfo('Password reset', `<p>New temporary password for <b>${esc(u.name)}</b> (${esc(u.username)}):</p><div class="kv"><div><span>Temporary password</span><b>${esc(pw)}</b></div></div>`);
        } else if (act === 'disable' || act === 'enable') {
          await api('PATCH', '/api/users/' + id, { active: act === 'enable' }); toast(act === 'enable' ? 'User enabled' : 'User disabled and signed out');
        } else if (act === 'deluser') {
          if (!confirm(`Delete the account of ${u.name} (${u.username})? Their past activity stays in the log.`)) return;
          await api('DELETE', '/api/users/' + id); toast('User deleted');
        }
        render();
      }
    } catch (e) { showErr(e); }
  }

  // ---------- accounts & sign-in ----------
  function openInfo(title, html) {
    $('#modalBox').innerHTML = `<div class="head"><h2>${esc(title)}</h2><button class="btn small" data-close>Close</button></div>${html}`;
    $('#modal').classList.add('on');
  }
  function openAccount() {
    openInfo('My account', `<div class="kv"><div><span>Name</span><b>${esc(me.name)}</b></div><div><span>Username</span><b>${esc(me.username)}</b></div><div><span>Role</span><b>${ROLE_LABEL[me.role]}</b></div></div>
      <form id="pwForm" class="pwform"><h3>Change password</h3>
        <label>Current password <input type="password" id="pwCur" autocomplete="current-password" required></label>
        <label>New password <input type="password" id="pwNew" autocomplete="new-password" required minlength="8"></label>
        <label>Repeat new password <input type="password" id="pwNew2" autocomplete="new-password" required></label>
        <div class="err" id="pwErr"></div><button class="btn primary" type="submit">Change password</button></form>
      <div style="margin-top:16px;border-top:1px solid var(--border);padding-top:14px"><button class="btn" id="btnLogout">Sign out</button></div>`);
    $('#pwForm').onsubmit = async e => {
      e.preventDefault();
      if ($('#pwNew').value !== $('#pwNew2').value) { $('#pwErr').textContent = 'The new passwords do not match.'; return; }
      try { await api('POST', '/api/me/password', { current: $('#pwCur').value, password: $('#pwNew').value }); $('#modal').classList.remove('on'); toast('Password changed. Other devices were signed out.'); }
      catch (err) { $('#pwErr').textContent = err.message; }
    };
    $('#btnLogout').onclick = logout;
  }
  async function logout() {
    try { await api('POST', '/api/logout'); } catch (e) { /* ignore */ }
    me = null; dataset = null; pending = null; R = null; resultList = []; currentId = null;
    $('#modal').classList.remove('on'); showAuth('login');
  }
  function showAuth(mode, msg) {
    document.body.classList.add('locked');
    const a = $('#auth'); a.hidden = false;
    const T = {
      login: ['Sign in', 'Use the username and password given to you by the admin.', 'Sign in'],
      setup: ['Create the admin account', 'This is the first time the system has been opened. The admin account you create here can add the other users.', 'Create admin account'],
      change: ['Choose your own password', `Welcome${me ? ', ' + esc(me.name) : ''}. Your password was set by an admin – please choose a new one to continue.`, 'Save password'],
    }[mode];
    const f = (id, label, type, ac, extra) => `<label for="${id}">${label}</label><input id="${id}" type="${type}" autocomplete="${ac}" required ${extra || ''}>`;
    const fields = mode === 'login' ? f('aUser', 'Username', 'text', 'username', 'autofocus') + f('aPass', 'Password', 'password', 'current-password')
      : mode === 'setup' ? f('aName', 'Your full name', 'text', 'name', 'autofocus') + f('aUser', 'Username', 'text', 'username', 'pattern="[A-Za-z0-9._\\-]{3,50}"') + f('aPass', 'Password (8+ characters, letters and numbers)', 'password', 'new-password', 'minlength="8"') + f('aPass2', 'Repeat password', 'password', 'new-password')
      : f('aCur', 'Temporary password', 'password', 'current-password', 'autofocus') + f('aPass', 'New password (8+ characters, letters and numbers)', 'password', 'new-password', 'minlength="8"') + f('aPass2', 'Repeat new password', 'password', 'new-password');
    a.innerHTML = `<form class="authbox" id="authForm"><div class="brand">${BRAND}Result Analyzer</div><h2>${T[0]}</h2><p class="sub">${T[1]}</p>${fields}
      <div class="err" id="authErr">${esc(msg || '')}</div><button class="btn primary" type="submit">${T[2]}</button>
      ${mode === 'change' ? '<button type="button" class="btn" id="authOut">Sign out</button>' : ''}</form>`;
    const err = t => $('#authErr').textContent = t;
    if ($('#authOut')) $('#authOut').onclick = logout;
    $('#authForm').onsubmit = async e => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        if (mode !== 'login' && $('#aPass').value !== $('#aPass2').value) throw new Error('The passwords do not match.');
        if (mode === 'login') { const r = await api('POST', '/api/login', { username: $('#aUser').value, password: $('#aPass').value }); me = r.user; }
        else if (mode === 'setup') { await api('POST', '/api/setup', { name: $('#aName').value, username: $('#aUser').value, password: $('#aPass').value }); me = (await api('GET', '/api/me')).user; }
        else { await api('POST', '/api/me/password', { current: $('#aCur').value, password: $('#aPass').value }); me.mustChange = false; }
        if (me.mustChange) return showAuth('change');
        await enterApp();
      } catch (x) { err(x.message); btn.disabled = false; }
    };
  }
  async function boot() {
    try {
      const st = await api('GET', '/api/status');
      me = st.user || null;
      if (!me) return showAuth(st.setupNeeded ? 'setup' : 'login');
      if (me.mustChange) return showAuth('change');
      await enterApp();
    } catch (e) {
      $('#auth').innerHTML = `<div class="authbox"><div class="brand">${BRAND}Result Analyzer</div><h2>Cannot reach the server</h2><p class="sub">Make sure the Result Analyzer server is running, then reload this page.</p></div>`;
    }
  }
  async function enterApp() {
    const [subs, rl, list] = await Promise.all([api('GET', '/api/subjects'), api('GET', '/api/rules'), api('GET', '/api/results')]);
    master = withHandbook(subs || {}); rules = Object.assign({}, A.DEFAULT_RULES, rl || {}); resultList = list || [];
    splash(); $('#auth').hidden = true; document.body.classList.remove('locked');
    const saved = +localStorage.getItem(LS_CUR);
    const pick = resultList.find(r => r.id === saved) || resultList[0];
    currentId = null; dataset = null; reanalyze();
    if (pick) { await openResult(pick.id); }
    else { view = canEdit() ? 'upload' : 'results'; renderHeader(); render(); }
  }
  async function openResult(id) {
    const r = await api('GET', '/api/results/' + id);
    currentId = id; dataset = r.dataset; fill = null; localStorage.setItem(LS_CUR, String(id));
    for (const k of Object.keys(ui)) if (k !== 'masterOnly') delete ui[k];
    reanalyze();
    if (!NEEDS_DATA.has(view)) view = 'overview';
    renderHeader(); render(); window.scrollTo(0, 0);
  }

  V.overview = function () {
    const S = R.students, n = S.length, pass = S.filter(s => s.pass), fail = n - pass.length;
    const passPct = n ? pass.length / n * 100 : 0;
    const dist = S.filter(s => s.pass && s.pct >= 70).length;
    const L = I.learners;
    const gradeOrder = ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F'];
    const gc = {}; S.forEach(s => gc[s.grade] = (gc[s.grade] || 0) + 1);
    const grades = gradeOrder.filter(g => gc[g]);
    const subs = Object.values(R.subjects);
    const health = { Strong: 0, Moderate: 0, Low: 0 }; subs.forEach(x => health[I.subjects[x.code].health]++);
    const ranked = subs.slice().sort((a, b) => ({ Low: 0, Moderate: 1, Strong: 2 }[I.subjects[a.code].health] - { Low: 0, Moderate: 1, Strong: 2 }[I.subjects[b.code].health]) || a.passPct - b.passPct);
    const topRows = subs.filter(x => !/^\d{2}[A-Z]+8/.test(x.code) || subs.length < 8).sort((a, b) => a.avgTotal - b.avgTotal).slice(0, 8)
      .map(x => ({ label: subjName(x.code) || x.code, full: subjLabel(x.code), top: x.max, avg: x.avgTotal, low: x.min, go: 'subjects|sel|' + x.code }));
    const sg = I.sgpaStats;
    const o = U('overview', {}); if (!['fail', 'border', 'risk'].includes(o.att)) o.att = 'fail'; if (o.stat !== 'subjects') o.stat = 'students';
    // marks bands
    const first = S.filter(s => s.pass && s.pct >= 60 && s.pct < 70).length;
    const bands = [['70% +', dist, '#0f8a6c'], ['60–70%', first, '#7fcdb6'], ['Below 60%', pass.length - dist - first, '#c3b59a'], ['Not cleared', fail, '#e8793a']].filter(x => x[1]);
    // CIA / SEE averages over every mark that has both
    let ci = 0, cm = 0, se = 0, sm = 0;
    S.forEach(s => s.marks.forEach(m => { const x = R.subjects[m.code]; if (x && typeof m.cia === 'number' && typeof m.see === 'number') { ci += m.cia; cm += x.ciaMax; se += m.see; sm += x.seeMax; } }));
    const imp = cm && sm ? [['CIA', ci / cm * 100], ['Overall', (ci + se) / (cm + sm) * 100], ['SEE', se / sm * 100]] : [];
    const tops = S.filter(s => s.rank).sort((a, b) => a.rank - b.rank).slice(0, 6);
    const clean = subs.filter(x => x.passed === x.appeared).length;
    const [num, den, cap] = o.stat === 'students' ? [pass.length, n, 'students cleared all'] : [clean, subs.length, 'subjects with no failures'];
    const fill = den ? Math.floor(num / den * 40) : 0;
    const most = grades.slice().sort((a, b) => gc[b] - gc[a])[0];
    const thumb = x => `<svg width="66" height="66" viewBox="0 0 66 66" role="img" aria-label="${x.passPct.toFixed(0)}% passed"><circle cx="33" cy="33" r="27" fill="none" stroke="rgba(255,255,255,.65)" stroke-width="6"/><circle cx="33" cy="33" r="27" fill="none" stroke="#0f8a6c" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(x.passPct * 1.6965).toFixed(1)} 170" transform="rotate(-90 33 33)"/><text x="33" y="37.500" text-anchor="middle" font-size="13" font-weight="600" fill="currentColor">${Math.floor(x.passPct)}%</text></svg>`;
    const list = { fail: S.filter(s => !s.pass).sort((a, b) => b.failCount - a.failCount).map(s => ({ s, d: `${s.failCount} subject${s.failCount === 1 ? '' : 's'} not cleared: ${s.failed.map(m => m.code).join(', ')}` })),
      border: I.borderline.justFailed.map(r => ({ s: r.st, d: `${r.m.code}: short by ${fmt(r.short)} in SEE` })),
      risk: I.atRisk.map(r => ({ s: r.st, d: `Weak internals in ${r.weak.length} subjects` })) };
    const more = { fail: 'failed', border: 'insights|tab|border', risk: 'insights|tab|risk' }[o.att], shown = list[o.att];
    const M = R.meta || {};
    const facts = [M.program && resultTitle(), M.semester && 'Semester ' + M.semester, M.examType, M.examYear, subs.length + ' subjects'].filter(Boolean);
    return `<div class="ov"><div class="ov-main">
      <section class="card rhead"><div class="rh-top"><div class="rh-t"><div class="rh-inst">${esc(M.institution || 'Result analysis')}</div><h2>${esc(M.program || resultTitle())}</h2>
          <p>${esc(facts.join('  ·  '))}</p></div>
          <div class="rh-act noprint"><button class="btn" data-view="exam">Exam office</button><button class="btn primary" data-view="report">Official report</button></div></div>
        <div class="rh-kpi">${[['Students appeared', n, 'students'], ['Passed all subjects', pass.length, 'passed'], ['With failures', fail, 'failed'], ['Pass percentage', passPct.toFixed(2) + '%', 'passed'], ['Average SGPA', fmt(sg.mean, 2), 'toppers'], ['Highest SGPA', tops.length ? fmt(tops[0].sgpa, 2) : '–', 'toppers']].map(([k, v, g]) => `<button data-view="${g}"><span>${k}</span><b data-roll>${v}</b></button>`).join('')}</div></section>
      <section class="card c-top"><div class="cardh"><h3>Top students</h3><span class="chip" data-view="toppers">All ranks</span></div>
        <div class="people">${tops.map((s, i) => `<button class="person" data-stu="${esc(s.usn)}" title="${esc(s.name)}">${avatar(s.name, i)}<b>${esc(nice(s.name))}</b><small>SGPA ${fmt(s.sgpa, 2)}</small></button>`).join('') || '<p class="muted">No ranked students.</p>'}</div></section>
      <section class="card c-cls"><div class="cardh"><h3>Average marks</h3><span class="chip" data-go="insights|tab|naac">Classes</span></div>
        <div class="huge"><span data-roll>${fmt(I.pctStats.mean, 1)}</span><small>%</small></div>
        <div class="split4">${bands.map(x => `<i style="flex:${x[1]} 0 0;background:${x[2]}" data-tip="${x[0]}: ${x[1]} students"></i>`).join('')}</div>
        <div class="lg4">${bands.map(x => `<span><i style="background:${x[2]}"></i><b>${x[1]}</b> ${x[0]}</span>`).join('')}</div>
        <p class="muted" style="margin:14px 0 0;font-size:12px">Average SGPA <b style="color:var(--text)">${fmt(sg.mean, 2)}</b> · median ${fmt(sg.median, 2)} · SD ${fmt(sg.sd, 2)}</p></section>
      <section class="card c-imp"><div class="cardh"><h3>CIA vs SEE</h3><span class="chip" data-view="ciasee" aria-label="Open CIA vs SEE">→</span></div>
        ${imp.length ? `<div class="imp">${imp.map(([l, v], i) => `<div class="${i === 1 ? 'mid' : ''}" data-tip="${l}: ${v.toFixed(1)}% average"><b>${v.toFixed(0)}%</b><i style="height:${(v * .74).toFixed(1)}%"></i>${l}</div>`).join('')}</div>` : '<p class="muted">No CIA and SEE marks in this result set.</p>'}</section>
      <section class="card c-stat"><div class="cardh"><h3>Statistics</h3><div class="seg noprint"><button class="${o.stat === 'students' ? 'on' : ''}" data-seg="overview|stat|students">Students</button><button class="${o.stat === 'subjects' ? 'on' : ''}" data-seg="overview|stat|subjects">Subjects</button></div></div>
        <div class="frac"><div class="huge"><span data-roll>${num}</span></div><span class="bar"></span><div class="huge"><span data-roll>${den}</span></div><span class="muted">${cap}</span></div>
        <div class="ticks" aria-hidden="true">${Array.from({ length: 40 }, (_, i) => `<i class="${i < fill ? 'f' : ''}" style="--i:${i}"></i>`).join('')}</div>
        <div class="duo"><div data-go="failed">${icon('failed')}<b>${fail}</b><span>With failures · ${S.reduce((a, s) => a + s.failCount, 0)} entries</span></div>
          <div data-go="insights|lv|advanced">${icon('insights')}<b>${L.advanced.length}</b><span>Advanced learners · ${L.slow.length} slow</span></div></div></section>
      <div class="c-r"><section class="card inkc"><div class="msg" data-view="check"><span class="ic2">${R.issues.length ? '!' : '✓'}</span><div><b>${R.issues.length ? R.issues.length + ' data-check notes' : 'Data check is clean'}</b><small>${R.issues.length ? 'See what is missing or different' : 'No problems found in the marks'}</small></div><span class="go">→</span></div></section>
        <section class="card promo"><div class="pl2"><b>Reports</b><span>✓ Official report</span><span>✓ Exam office</span><span>✓ Faculty report</span><span>✓ Research insights</span></div>
          <div class="pr2"><h3>Ready to print and sign</h3><p>The official result analysis report, with signature blocks.</p><span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-view="report">Open report</button><button class="btn" data-view="exam">Exam office</button></span></div></section></div>
    </div>
    <aside class="ov-side">
      <section><div class="sem">${esc([R.meta.semester && 'Semester ' + R.meta.semester, R.meta.examYear].filter(Boolean).join(', ') || 'Grades')}</div>
        <div class="days" role="group" aria-label="Students in each grade">${grades.map(g => `<button class="day ${g === most ? 'on' : ''}" data-go="${g === 'F' ? 'failed' : 'passed|grade|' + esc(g)}" title="${g === 'F' ? 'With failures' : 'Grade ' + g}: ${gc[g]} students">${esc(g)}<b>${gc[g]}</b></button>`).join('')}</div></section>
      <section><div class="cardh"><h3>Subjects to watch</h3><span class="chip" data-view="subjects">All ${subs.length}</span></div>
        <div class="vids">${ranked.slice(0, 6).map(x => `<div class="vid ${I.subjects[x.code].health}" data-go="subjects|sel|${esc(x.code)}"><div class="th">${thumb(x)}</div><div class="tt">${esc(subjName(x.code) || x.code)}</div><div class="mm">${esc(subjName(x.code) ? x.code : x.appeared + ' students')} · avg ${fmt(x.avgTotal, 0)}</div></div>`).join('')}</div></section>
      <section><div class="cardh"><h3>Needs attention</h3><span class="chip" data-go="${more}">See all ${shown.length}</span></div>
        <div class="tabs2">${[['fail', 'Failures'], ['border', 'Borderline'], ['risk', 'Early warning']].map(([k, l]) => `<button class="${o.att === k ? 'on' : ''}" data-seg="overview|att|${k}">${l}</button>`).join('')}</div>
        <div class="nots">${shown.slice(0, 4).map((r, i) => `<button class="not" data-stu="${esc(r.s.usn)}">${avatar(r.s.name, i)}<div><b>${esc(nice(r.s.name))}</b><small>${esc(r.d)}</small></div><span class="vw">View</span></button>`).join('') || '<p class="muted">No students here.</p>'}</div></section>
    </aside></div>
    <div class="split">
      <div class="card"><div class="cardh"><h3>Batch performance</h3>${R.meta.examYear ? `<span class="chip static">${esc(R.meta.examYear)}</span>` : ''}</div>
        <div class="ringwrap">${rings([{ label: 'Pass percentage', v: passPct, color: '#0f8a6c' }, { label: 'Average % of marks', v: I.pctStats.mean, color: '#f08a4b' }, { label: 'Distinction & above', v: dist / n * 100, color: '#8fd0c0' }], 200)}
          <div class="capside"><div class="bignum">${passPct.toFixed(1)}%</div><div class="biglab">Pass percentage</div>
          ${dlist([{ color: '#0f8a6c', v: passPct.toFixed(0) + '%', label: 'Passed every subject' }, { color: '#f08a4b', v: fmt(I.pctStats.mean, 0) + '%', label: 'Average % of marks' }, { color: '#8fd0c0', v: (dist / n * 100).toFixed(0) + '%', label: 'Distinction & above (70%+)' }])}</div></div></div>
      <div class="card"><div class="cardh"><h3>Grade distribution</h3><span class="chip" data-view="passed">View all</span></div>
        <div style="display:flex;gap:22px;align-items:stretch;flex-wrap:wrap">
          <div style="flex:1;min-width:260px">${caps(grades.map(g => ({ label: g, v: gc[g], cls: g === 'F' ? 'cbad' : undefined, tip: `${g}: ${gc[g]} students (${(gc[g] / n * 100).toFixed(1)}%)`, go: g === 'F' ? 'failed' : 'passed|grade|' + g })))}</div>
          <div class="capside"><div class="bignum">${n}</div><div class="biglab">Students graded</div>
            ${dlist(grades.map((g, i) => ({ color: g === 'F' ? '#e0585a' : ['#0f8a6c', '#45b899', '#9adcc8', '#f6b48c', '#8a9c96'][Math.min(i, 4)], v: gc[g], label: g === 'F' ? 'With failures' : 'Grade ' + g })))}</div></div></div>
    </div>
    <div class="card"><div class="cardh"><h3>Subjects vs topper</h3><span class="chip static">lowest average first</span></div>${pillRows(topRows)}</div>
    <div class="card"><div class="cardh"><h3>Subject health · all ${subs.length} subjects</h3>
      <div class="seg noprint">${['All', 'Low', 'Moderate', 'Strong'].map(k => `<button class="${(ui.overview && ui.overview.health || 'All') === k ? 'on' : ''}" data-seg="overview|health|${k}">${k === 'All' ? 'All' : k} <span class="muted">${k === 'All' ? subs.length : health[k]}</span></button>`).join('')}</div></div>
      <p class="muted" style="margin:-4px 0 12px;font-size:12.5px">Weakest first. <b>Strong</b>: pass ≥ 98% and average ≥ 70. <b>Low</b>: pass below 95%, average below 62, or 3+ warning flags. <b>Moderate</b>: the rest. Click a subject for its full analysis.</p>
      <div class="grid g3">${ranked.filter(x => { const h = ui.overview && ui.overview.health || 'All'; return h === 'All' || I.subjects[x.code].health === h; }).map(x => subjectCard(x.code)).join('') || '<p class="muted">No subjects in this group.</p>'}</div></div>`;
  };
  function resultTitle() { const r = resultList.find(x => x.id === currentId); return r ? r.title + (r.batch ? ' · Batch ' + r.batch : '') : ''; }

  V.insights = function () {
    const f = U('insights', { tab: 'learners', lv: 'slow' }); if (!f.tab) f.tab = 'learners'; if (!['advanced', 'average', 'slow'].includes(f.lv)) f.lv = 'slow';
    const n = R.students.length, L = I.learners;
    const tabs = [['learners', 'Learner levels'], ['stats', 'Subject statistics'], ['border', 'Borderline marks'], ['risk', 'Early warning'], ['attain', 'Outcome attainment'], ['naac', 'Pass % & classes']];
    let h = `<h2>Research insights</h2><p class="sub">Measures used in result-analysis reports and NAAC / IQAC documentation, worked out from this result set. Every table exports to Excel.</p>
      <div class="seg noprint" style="margin-bottom:16px">${tabs.map(([k, l]) => `<button class="${f.tab === k ? 'on' : ''}" data-seg="insights|tab|${k}">${l}</button>`).join('')}</div>`;
    if (f.tab === 'learners') {
      const lc = (k, label, color, desc) => `<div class="lcard ${f.lv === k ? 'on' : ''}" data-seg="insights|lv|${k}"><div class="muted">${label}</div><div class="n">${L[k].length}</div>
        <div class="muted" style="font-size:12px">${(L[k].length / n * 100).toFixed(1)}% · ${desc}</div><div class="bar"><div style="width:${L[k].length / n * 100}%;background:${color}"></div></div></div>`;
      h += `<div class="note">NAAC 2.2.1 asks how the institution identifies <b>slow and advanced learners</b>. Here a student is an <b>advanced learner</b> at ≥ ${rules.advPct}% of total marks with every subject passed, and a <b>slow learner</b> below ${rules.slowPct}% or with any failed subject. Change the thresholds in <a href="#" data-go="master|tab|rules">Subject names & rules</a>.</div>
        <div class="lcards">${lc('advanced', 'Advanced learners', '#0f8a6c', `≥ ${rules.advPct}% marks`)}${lc('average', 'Average learners', '#8fd0c0', `${rules.slowPct}–${rules.advPct}%`)}${lc('slow', 'Slow learners', '#e0585a', `< ${rules.slowPct}% or failed`)}</div>
        <div class="card">${table('learners', [
          { key: 'sno', label: 'S.No', num: 1 }, { key: 'usn', label: 'USN' }, { key: 'name', label: 'Name' }, { key: 'group', label: 'Group' },
          { key: 'pct', label: '% marks', num: 1, dec: 2 }, { key: 'sgpa', label: 'SGPA', num: 1, dec: 2 }, { key: 'failCount', label: 'Failed', num: 1 },
          { key: 'weak', label: 'Weakest subject', get: s => { const m = s.marks.slice().sort((a, b) => (a.total || 0) - (b.total || 0))[0]; return m ? `${m.code} (${fmt(m.total)})` : ''; } },
          { key: 'cat', label: 'Level', get: s => ({ advanced: 'Advanced', average: 'Average', slow: 'Slow' })[s.learner] },
        ], L[f.lv], { noun: 'students', sheet: ({ advanced: 'Advanced learners', average: 'Average learners', slow: 'Slow learners' })[f.lv], sort: 'pct', dir: f.lv === 'slow' ? 1 : -1, onRow: openStudent })}</div>`;
    } else if (f.tab === 'stats') {
      const rows = Object.values(R.subjects).map(S => Object.assign({ S, X: I.subjects[S.code] }));
      h += `<div class="note"><b>Performance index</b> = average grade point × 10 (fails count as 0). <b>Skew</b> below 0 means most students scored above the average; above 0 means most scored below it. <b>CIA–SEE r</b> is the correlation between internal and final-exam marks: near 1 means internals predict the exam well; below 0.3 suggests internal marks may not reflect exam performance. A subject is flagged when its fail rate, average, spread, skew or CIA–SEE gap crosses the usual warning thresholds.</div>
      <div class="card">${table('substats', [
        { key: 'code', label: 'Code', get: r => r.S.code }, { key: 'name', label: 'Subject', get: r => subjName(r.S.code) },
        { key: 'health', label: 'Health', get: r => r.X.health, html: r => healthTag(r.X.health), sortv: r => ({ Low: 0, Moderate: 1, Strong: 2 })[r.X.health] },
        { key: 'n', label: 'Students', num: 1, get: r => r.S.appeared }, { key: 'pass', label: 'Pass %', num: 1, dec: 1, get: r => r.S.passPct },
        { key: 'mean', label: 'Mean', num: 1, dec: 1, get: r => r.X.stats.mean }, { key: 'median', label: 'Median', num: 1, dec: 1, get: r => r.X.stats.median },
        { key: 'sd', label: 'SD', num: 1, dec: 1, get: r => r.X.stats.sd }, { key: 'skew', label: 'Skew', num: 1, dec: 2, get: r => r.X.stats.skew },
        { key: 'iqr', label: 'Middle 50%', get: r => `${fmt(r.X.stats.q1, 0)}–${fmt(r.X.stats.q3, 0)}` },
        { key: 'max', label: 'Max', num: 1, get: r => r.X.stats.max }, { key: 'min', label: 'Min', num: 1, get: r => r.X.stats.min },
        { key: 'pi', label: 'Perf. index', num: 1, dec: 1, get: r => r.X.pi }, { key: 'r', label: 'CIA–SEE r', num: 1, dec: 2, get: r => r.X.r },
        { key: 'gap', label: 'CIA−SEE gap', num: 1, dec: 1, get: r => r.S.gap },
        { key: 'flags', label: 'Flags', wrap: true, get: r => r.X.flags.join('; ') },
      ], rows, { noun: 'subjects', sheet: 'Subject statistics', sort: 'health', dir: 1, onRow: r => go('subjects', { sel: r.S.code }) })}</div>`;
    } else if (f.tab === 'border') {
      const B = I.borderline, pm = rules.seeMax * rules.seeMinPct / 100;
      const cols = extra => [{ key: 'usn', label: 'USN', get: r => r.st.usn }, { key: 'name', label: 'Name', get: r => r.st.name }, { key: 'code', label: 'Subject', get: r => r.m.code },
        { key: 'sn', label: 'Subject name', get: r => subjName(r.m.code) }, { key: 'cia', label: 'CIA', num: 1, get: r => r.m.cia }, { key: 'see', label: 'SEE', num: 1, get: r => r.m.see }].concat(extra);
      h += `<div class="note">SEE pass mark is ${pm} / ${rules.seeMax}. These lists help plan revaluation, moderation and remedial support. The margin (${rules.borderline} marks) can be changed in Subject names & rules.</div>
      <div class="grid g2"><div class="card"><div class="cardh"><h3>Missed the SEE pass mark by ≤ ${rules.borderline}</h3><span class="pill bad">${B.justFailed.length}</span></div>
        ${table('justFailed', cols([{ key: 'short', label: 'Short by', num: 1, get: r => r.short }]), B.justFailed, { noun: 'entries', sheet: 'Just failed SEE', sort: 'short', dir: 1, onRow: r => openStudent(r.st) })}</div>
      <div class="card"><div class="cardh"><h3>Passed SEE with < ${rules.borderline} marks to spare</h3><span class="pill warn">${B.justPassed.length}</span></div>
        ${table('justPassed', cols([{ key: 'margin', label: 'Margin', num: 1, get: r => r.margin }]), B.justPassed, { noun: 'entries', sheet: 'Scraped through SEE', sort: 'margin', dir: 1, onRow: r => openStudent(r.st) })}</div></div>`;
    } else if (f.tab === 'risk') {
      h += `<div class="note">Students whose internal (CIA) marks are below 50% in three or more subjects, or in two or more with a failure. Weak internals usually show up before final-exam failures, so these students are good candidates for mentoring and remedial classes.</div>
      <div class="card">${table('risk', [{ key: 'usn', label: 'USN', get: r => r.st.usn }, { key: 'name', label: 'Name', get: r => r.st.name }, { key: 'group', label: 'Group', get: r => r.st.group },
        { key: 'n', label: 'Weak CIA subjects', num: 1, get: r => r.weak.length },
        { key: 'list', label: 'Subjects (CIA)', wrap: true, get: r => r.weak.map(m => `${m.code} (${m.cia}/${m.ciaMax})`).join(', ') },
        { key: 'res', label: 'Result', get: r => r.st.pass ? 'Pass' : `Fail (${r.st.failCount})`, html: r => resultPill(r.st) }],
        I.atRisk, { noun: 'students', sheet: 'Early warning', sort: 'n', dir: -1, onRow: r => openStudent(r.st) })}</div>`;
    } else if (f.tab === 'attain') {
      h += attainmentTab();
    } else {
      const order = ['Outstanding', 'First Class Exemplary', 'First Class Distinction', 'First Class', 'Higher Second Class', 'Second Class', 'Pass Class', 'Fail / Re-appear'];
      const pass = R.students.filter(s => s.pass).length;
      const rows = order.filter(k => I.classes[k]).map(k => ({ k, n: I.classes[k], pct: +(I.classes[k] / n * 100).toFixed(2) }));
      h += `<div class="note">Summary in the format used for NAAC 2.6.3 (pass percentage) and annual result-analysis reports. Classes follow the handbook's % of marks bands.</div>
      <div class="grid g2"><div class="card"><h3>Pass percentage</h3>${table('naacpass', [{ key: 'prog', label: 'Programme' }, { key: 'sem', label: 'Semester' }, { key: 'exam', label: 'Exam' },
          { key: 'app', label: 'Appeared', num: 1 }, { key: 'pass', label: 'Passed', num: 1 }, { key: 'pct', label: 'Pass %', num: 1, dec: 2 }],
          [{ prog: R.meta.program || '', sem: R.meta.semester || '', exam: R.meta.examYear || '', app: n, pass, pct: +(pass / n * 100).toFixed(2) }], { noun: 'rows', sheet: 'Pass percentage' })}
        <h3 style="margin-top:18px">By specialisation group</h3>${table('naacgroup', [{ key: 'g', label: 'Group' }, { key: 'app', label: 'Appeared', num: 1 }, { key: 'pass', label: 'Passed', num: 1 }, { key: 'pct', label: 'Pass %', num: 1, dec: 1 }],
          groups().map(g => { const ss = R.students.filter(s => s.group === g), p = ss.filter(s => s.pass).length; return { g, app: ss.length, pass: p, pct: +(p / ss.length * 100).toFixed(1) }; }), { noun: 'groups', sheet: 'Pass % by group', sort: 'app', dir: -1 })}</div>
      <div class="card"><h3>Class / division</h3>${caps(rows.map((r, i) => ({ label: r.k.replace(' / Re-appear', ''), v: r.n, cls: /Fail/.test(r.k) ? 'cbad' : undefined, tip: `${r.k}: ${r.n} (${r.pct}%)` })))}
        <div style="margin-top:14px">${table('classes', [{ key: 'k', label: 'Class' }, { key: 'n', label: 'Students', num: 1 }, { key: 'pct', label: '%', num: 1, dec: 2 }], rows, { noun: 'classes', sheet: 'Class summary' })}</div></div></div>`;
    }
    return h;
  };

  V.compare = function () {
    const f = U('compare', { ids: '' });
    if (resultList.length < 2) return `<h2>Compare result sets</h2><div class="empty"><p>Upload at least two result sets (for example two semesters of the same batch, or the same semester for two batches) to compare them.</p></div>`;
    const chosen = (f.ids ? f.ids.split(',').map(Number) : resultList.slice(0, 2).map(r => r.id)).filter(id => resultList.some(r => r.id === id)).sort((a, b) => a - b);   // oldest upload first
    let h = `<h2>Compare result sets</h2><p class="sub">Trends across semesters or batches. Students who appear in more than one set (same USN) get a running CGPA and a trend.</p>
      <div class="card noprint"><h3>Choose result sets</h3><div class="filters">${resultList.map(r => `<label class="chip"><input type="checkbox" data-cmp="${r.id}" ${chosen.includes(r.id) ? 'checked' : ''}> ${esc(r.title)}${r.batch ? ' · ' + esc(r.batch) : ''}</label>`).join('')}</div></div>`;
    const C = compareCache[chosen.join(',')];
    if (chosen.length < 2) return h + '<div class="empty">Tick at least two result sets.</div>';
    if (!C) { loadCompare(chosen); return h + '<div class="empty">Loading result sets…</div>'; }
    const S = C.sets;
    h += `<div class="grid g2"><div class="card"><h3>Pass percentage</h3>${caps(S.map((s, i) => ({ label: s.title, v: s.passPct, text: s.passPct.toFixed(1) + '%', tip: `${s.title}: ${s.passed}/${s.n} passed` })), true)}</div>
      <div class="card"><h3>Average SGPA</h3>${caps(S.map(s => ({ label: s.title, v: s.avgSgpa || 0, text: fmt(s.avgSgpa, 2), tip: `${s.title}: average SGPA ${fmt(s.avgSgpa, 2)}` })), true)}</div></div>
      <div class="card">${table('cmpSets', [{ key: 'title', label: 'Result set' }, { key: 'n', label: 'Students', num: 1 }, { key: 'passed', label: 'Passed', num: 1 },
        { key: 'passPct', label: 'Pass %', num: 1, dec: 2 }, { key: 'avgSgpa', label: 'Avg SGPA', num: 1, dec: 2 }, { key: 'avgPct', label: 'Avg % marks', num: 1, dec: 2 },
        { key: 'distinction', label: 'Distinction+', num: 1 }, { key: 'subjects', label: 'Subjects', num: 1 }], S, { noun: 'result sets', sheet: 'Comparison' })}</div>`;
    h += `<div class="card"><div class="cardh"><h3>Students across these sets</h3><span class="chip static">${C.students.length} matched by USN</span></div>
      ${C.students.length ? table('cmpStudents', [{ key: 'usn', label: 'USN' }, { key: 'name', label: 'Name' }].concat(S.map((s, i) => ({ key: 's' + i, label: short(s.title) + ' SGPA', num: 1, dec: 2, get: x => x.sems[i] ? x.sems[i].sgpa : null }))).concat([
        { key: 'cgpa', label: 'CGPA', num: 1, dec: 2 }, { key: 'trend', label: 'Trend', num: 1, dec: 2, html: x => x.trend == null ? '–' : `<span class="${x.trend < -0.5 ? 'cellbad' : ''}">${x.trend > 0 ? '▲' : x.trend < 0 ? '▼' : '•'} ${Math.abs(x.trend).toFixed(2)}</span>` },
        { key: 'backlogs', label: 'Backlogs', num: 1, html: x => x.backlogs ? `<span class="cellbad">${x.backlogs}</span>` : '0' }]),
        C.students, { noun: 'students', sheet: 'CGPA across sets', sort: 'trend', dir: 1 }) : '<p class="muted">No USN appears in more than one of the chosen sets – these look like different batches, so only the set-level comparison applies.</p>'}
      <p class="muted" style="font-size:12px;margin-top:10px">CGPA = credit-weighted grade points across the chosen sets; shown only when the student has no failed subject in them. Trend = last SGPA − first SGPA.</p></div>`;
    return h;
  };
  const short = t => t.length > 22 ? t.slice(0, 21) + '…' : t;
  const compareCache = {};
  async function loadCompare(ids) {
    try {
      const sets = await Promise.all(ids.map(id => api('GET', '/api/results/' + id)));
      compareCache[ids.join(',')] = A.compare(sets.map(r => ({ title: r.title + (r.batch ? ' (' + r.batch + ')' : ''), R: A.analyze(r.dataset, master, rules) })));
      if (view === 'compare') render();
    } catch (e) { showErr(e); }
  }

  function studentCols(extra) {
    return [
      { key: 'rank', label: 'Rank', num: 1 }, { key: 'sno', label: 'S.No', num: 1 }, { key: 'usn', label: 'USN' }, { key: 'name', label: 'Name' },
      { key: 'group', label: 'Specialisation group' },
      { key: 'res', label: 'Result', html: resultPill, xv: s => s.pass ? 'Pass' : `Fail (${s.failCount})`, sortv: s => s.failCount },
      { key: 'sgpa', label: 'SGPA', num: 1, dec: 2 }, { key: 'grade', label: 'Grade' }, { key: 'pct', label: '% marks', num: 1, dec: 2 },
      { key: 'classDesc', label: 'Class' },
    ].concat(extra || []);
  }
  function subjectMarkCols(list) {
    return list.map(code => ({ key: 'm_' + code, label: code, num: 1,
      get: s => { const m = s.marks.find(x => x.code === code); return m ? m.total : null; },
      sortv: s => { const m = s.marks.find(x => x.code === code); return m ? m.total : null; },
      html: s => { const m = s.marks.find(x => x.code === code); if (!m) return '<span class="muted">·</span>'; return m.pass ? fmt(m.total) : `<span class="cellbad" data-tip="${esc(A.REASON[m.status])} · CIA ${fmt(m.cia)} SEE ${fmt(m.see)}">${fmt(m.total)}✕</span>`; } }));
  }

  V.students = function () {
    const f = U('students', { res: '', grade: '', group: '', code: '', q: '', marks: '' });
    let rows = R.students.filter(s => textMatch(s, f.q)
      && (!f.res || (f.res === 'pass' ? s.pass : !s.pass)) && (!f.grade || s.grade === f.grade) && (!f.group || s.group === f.group)
      && (!f.code || s.marks.some(m => m.code === f.code)) && (!f.cls || s.classDesc === f.cls) && (!f.major || s.major === f.major));
    const showCodes = f.marks ? (f.code ? [f.code] : codes()) : [];
    return `<h2>All students</h2><p class="sub">Click a student for the full mark sheet. Turn on subject marks to see every total in one table (failed totals are marked ✕).</p>
    <div class="filters">${search('students', 'q', 'Search USN or name…')}
      ${sel('students', 'res', 'Result', [['pass', 'Passed all'], ['fail', 'Has failures']])}
      ${sel('students', 'grade', 'Grade', ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F'])}
      ${sel('students', 'cls', 'Class', ['Outstanding', 'First Class Exemplary', 'First Class Distinction', 'First Class', 'Higher Second Class', 'Second Class', 'Pass Class', 'Fail / Re-appear'])}
      ${sel('students', 'major', 'Major', majors())}
      ${sel('students', 'group', 'Group', groups())}
      ${sel('students', 'code', 'Took subject', codes().map(c => [c, subjLabel(c)]))}
      ${sel('students', 'marks', 'Subject marks', [['1', 'Show']], 'Hide')}</div>
    ${table('students', studentCols(subjectMarkCols(showCodes)), rows, { noun: 'students', sheet: 'Students', onRow: openStudent, sort: 'sno' })}`;
  };

  V.passed = function () {
    const f = U('passed', { grade: '', group: '', cls: '', q: '' });
    const all = R.students.filter(s => s.pass);
    const rows = all.filter(s => textMatch(s, f.q) && (!f.grade || s.grade === f.grade) && (!f.group || s.group === f.group) && (!f.cls || s.classDesc === f.cls));
    const gc = {}; all.forEach(s => gc[s.grade] = (gc[s.grade] || 0) + 1);
    const cc = {}; all.forEach(s => cc[s.classDesc] = (cc[s.classDesc] || 0) + 1);
    return `<h2>Passed students</h2><p class="sub">${all.length} of ${R.students.length} students cleared every subject in this semester (${(all.length / R.students.length * 100).toFixed(1)}%).</p>
    <div class="tiles">${['O', 'A+', 'A', 'B+', 'B', 'C', 'P'].filter(g => gc[g]).map(g => tile('Grade ' + g, gc[g], `${(gc[g] / all.length * 100).toFixed(1)}% of passed`)).join('')}</div>
    <div class="card"><h3>By class (from % of marks)</h3>${hbars(Object.entries(cc).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, v, go: 'passed|cls|' + k })))}</div>
    <div class="filters">${search('passed', 'q', 'Search USN or name…')}
      ${sel('passed', 'grade', 'Grade', ['O', 'A+', 'A', 'B+', 'B', 'C', 'P'])}
      ${sel('passed', 'cls', 'Class', Object.keys(cc))}
      ${sel('passed', 'group', 'Group', groups())}</div>
    ${table('passed', studentCols(), rows, { noun: 'students', sheet: 'Passed students', onRow: openStudent, sort: 'rank' })}`;
  };

  V.failed = function () {
    const f = U('failed', { code: '', reason: '', count: '', group: '', q: '', mode: 'student' });
    const all = R.students.filter(s => !s.pass);
    const failOk = m => !m.pass && (!f.code || m.code === f.code) && (!f.reason || m.status === f.reason);
    const studs = all.filter(s => textMatch(s, f.q) && (!f.group || s.group === f.group) && s.failed.some(failOk)
      && (!f.count || (f.count === '3' ? s.failCount >= 3 : s.failCount === +f.count)));
    const reasons = [...new Set(all.flatMap(s => s.failed.map(m => m.status)))].map(r => [r, A.REASON[r]]);
    const failCodes = [...new Set(all.flatMap(s => s.failed.map(m => m.code)))].sort();
    let h = `<h2>Failed students</h2><p class="sub">${all.length} students have ${all.reduce((a, s) => a + s.failCount, 0)} failed subject entries. Use "One row per failed subject" to get the supplementary-exam list.</p>
    <div class="tiles">${tile('Students with failures', all.length, `${(all.length / R.students.length * 100).toFixed(1)}% of batch`)}
      ${['SEE', 'NSAR', 'AB', 'NE', 'SHEET'].map(r => { const n = all.reduce((a, s) => a + s.failed.filter(m => m.status === r).length, 0); return n ? tile(A.REASON[r], n, 'subject entries') : ''; }).join('')}
      ${tile('Failed 1 subject', all.filter(s => s.failCount === 1).length)}${tile('Failed 2 subjects', all.filter(s => s.failCount === 2).length)}${tile('Failed 3 or more', all.filter(s => s.failCount >= 3).length)}</div>
    <div class="filters">${search('failed', 'q', 'Search USN or name…')}
      ${sel('failed', 'code', 'Subject', failCodes.map(c => [c, subjLabel(c)]))}
      ${sel('failed', 'reason', 'Reason', reasons)}
      ${sel('failed', 'count', 'No. of failures', [['1', '1 subject'], ['2', '2 subjects'], ['3', '3 or more']])}
      ${sel('failed', 'group', 'Group', groups())}
      ${sel('failed', 'mode', 'View', [['student', 'One row per student'], ['entry', 'One row per failed subject']], false)}</div>`;
    if (f.mode === 'entry') {
      const rows = []; for (const s of studs) for (const m of s.failed) if (failOk(m)) rows.push({ s, m });
      h += table('failedEntries', [
        { key: 'usn', label: 'USN', get: r => r.s.usn }, { key: 'name', label: 'Name', get: r => r.s.name },
        { key: 'code', label: 'Subject code', get: r => r.m.code }, { key: 'sn', label: 'Subject name', get: r => subjName(r.m.code) },
        { key: 'cia', label: `CIA`, num: 1, get: r => r.m.cia }, { key: 'see', label: 'SEE', num: 1, get: r => r.m.see }, { key: 'total', label: 'Total', num: 1, get: r => r.m.total },
        { key: 'reason', label: 'Reason', get: r => A.REASON[r.m.status], html: r => statusPill(r.m) + ' <span class="muted">' + esc(A.REASON[r.m.status]) + '</span>', xv: r => A.REASON[r.m.status] },
        { key: 'group', label: 'Group', get: r => r.s.group },
      ], rows, { noun: 'failed subject entries', sheet: 'Supplementary list', sort: 'code', onRow: r => openStudent(r.s) });
    } else {
      h += table('failed', [
        { key: 'sno', label: 'S.No', num: 1 }, { key: 'usn', label: 'USN' }, { key: 'name', label: 'Name' }, { key: 'group', label: 'Group' },
        { key: 'failCount', label: 'Failed', num: 1 },
        { key: 'subs', label: 'Failed subjects (CIA / SEE)', wrap: true, get: s => s.failed.map(m => `${m.code} (${fmt(m.cia)}/${fmt(m.see)} – ${A.REASON[m.status]})`).join('; '),
          html: s => s.failed.map(m => `<span class="pill bad" data-tip="${esc(subjLabel(m.code))} · ${esc(A.REASON[m.status])}">${esc(m.code)} · ${fmt(m.cia)}/${fmt(m.see)}</span>`).join(' ') },
        { key: 'cleared', label: 'Cleared', num: 1, get: s => s.marks.length - s.failCount },
      ], studs, { noun: 'students', sheet: 'Failed students', sort: 'failCount', dir: -1, onRow: openStudent });
    }
    return h;
  };

  V.subjects = function () {
    const f = U('subjects', { sel: '', area: '', st: '' });
    const subs = Object.values(R.subjects).filter(s => !f.area || s.area === f.area);
    let h = `<h2>Subject-wise analysis</h2><p class="sub">Click a subject for its mark distribution and student list.</p>
    <div class="filters">${sel('subjects', 'area', 'Area', [...new Set(Object.values(R.subjects).map(s => s.area))].sort())}</div>
    ${table('subjects', [
      { key: 'code', label: 'Code' }, { key: 'name', label: 'Subject name', get: s => subjName(s.code) || '' , html: s => esc(subjName(s.code)) || '<span class="muted">add in Subject names</span>' },
      { key: 'area', label: 'Area' }, { key: 'credits', label: 'Credits', num: 1 },
      { key: 'appeared', label: 'Students', num: 1 }, { key: 'passed', label: 'Passed', num: 1 }, { key: 'failed', label: 'Failed', num: 1, html: s => s.failed ? `<span class="cellbad">${s.failed}</span>` : '0' },
      { key: 'passPct', label: 'Pass %', num: 1, dec: 1 }, { key: 'avgCIA', label: 'Avg CIA', num: 1, dec: 1 }, { key: 'avgSEE', label: 'Avg SEE', num: 1, dec: 1 },
      { key: 'avgTotal', label: 'Avg total', num: 1, dec: 1 }, { key: 'sd', label: 'Std dev', num: 1, dec: 1 }, { key: 'max', label: 'Highest', num: 1 }, { key: 'min', label: 'Lowest', num: 1 },
    ].concat(A.BANDS.map(b => ({ key: 'b' + b, label: b, num: 1, get: s => s.bands[b] }))), subs, { noun: 'subjects', sheet: 'Subject analysis', sort: 'code', onRow: s => { ui.subjects.sel = s.code; render(); setTimeout(() => { const d = $('#subDetail'); if (d) d.scrollIntoView({ behavior: 'smooth' }); }, 30); } })}`;
    const S = f.sel && R.subjects[f.sel];
    if (S) {
      const rows = S.entries.filter(x => !f.st || (f.st === 'pass' ? x.m.pass : !x.m.pass)).map(x => ({ s: x.st, m: x.m }));
      h += `<div class="card" id="subDetail" style="margin-top:16px"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
        <div><h3 style="margin-bottom:2px">${esc(subjLabel(S.code))}</h3><div class="muted">${esc(S.area)} · ${fmt(S.credits)} credits · CIA /${S.ciaMax} · SEE /${S.seeMax}</div></div>
        <button class="btn small" data-close-sub>Close</button></div>
        <div class="kv"><div><span>Students</span><b>${S.appeared}</b></div><div><span>Passed</span><b>${S.passed}</b></div><div><span>Failed</span><b>${S.failed}</b></div>
        <div><span>Pass %</span><b>${S.passPct.toFixed(1)}%</b></div><div><span>Avg CIA</span><b>${fmt(S.avgCIA, 1)}</b></div><div><span>Avg SEE</span><b>${fmt(S.avgSEE, 1)}</b></div>
        <div><span>Avg total</span><b>${fmt(S.avgTotal, 1)}</b></div><div><span>Highest / lowest</span><b>${fmt(S.max)} / ${fmt(S.min)}</b></div></div>
        <div class="grid g2"><div><h3>Students by total marks</h3>${vbars(A.BANDS.slice().reverse().map(b => ({ label: b, v: S.bands[b], tip: `${b}: ${S.bands[b]} students` })))}</div>
        <div><h3>Result breakdown</h3>${hbars(Object.entries(S.byStatus).map(([k, v]) => ({ label: A.REASON[k], v, text: `${v} (${(v / S.appeared * 100).toFixed(1)}%)` })))}</div></div>
        <h3 style="margin-top:18px">By section and faculty</h3>${teachingTable('subjectTeach', teachingRows().filter(t => t.code === S.code), true)}
        <div class="filters" style="margin-top:14px">${sel('subjects', 'st', 'Show', [['pass', 'Passed'], ['fail', 'Failed']])}</div>
        ${table('subjectStudents', [
          { key: 'usn', label: 'USN', get: r => r.s.usn }, { key: 'name', label: 'Name', get: r => r.s.name }, { key: 'group', label: 'Group', get: r => r.s.group },
          { key: 'cia', label: 'CIA', num: 1, get: r => r.m.cia }, { key: 'see', label: 'SEE', num: 1, get: r => r.m.see }, { key: 'total', label: 'Total', num: 1, get: r => r.m.total },
          { key: 'gp', label: 'Grade pt', num: 1, get: r => r.m.gp }, { key: 'st', label: 'Status', html: r => statusPill(r.m), xv: r => A.REASON[r.m.status] },
        ], rows, { noun: 'students', sheet: S.code, sort: 'total', dir: -1, onRow: r => openStudent(r.s) })}</div>`;
    }
    return h;
  };

  V.toppers = function () {
    const f = U('toppers', { n: '10', group: '' });
    const N = +f.n;
    const ranked = R.students.filter(s => s.rank && (!f.group || s.group === f.group)).sort((a, b) => a.rank - b.rank).slice(0, N);
    let h = `<h2>Toppers & ranks</h2><p class="sub">Ranks only include students who passed every subject; ties on SGPA are broken by % of marks.</p>
    <div class="filters">${sel('toppers', 'n', 'Show top', ['5', '10', '20', '50'], false)}${sel('toppers', 'group', 'Group', groups())}</div>
    ${table('toppers', studentCols(), ranked, { noun: 'students', sheet: 'Toppers', sort: 'rank', onRow: openStudent })}
    <h3 style="margin-top:20px">Top 3 in each subject</h3>`;
    const rows = [];
    for (const S of Object.values(R.subjects).sort((a, b) => a.code.localeCompare(b.code))) {
      const t = S.entries.filter(x => x.m.pass).sort((a, b) => b.m.total - a.m.total);
      t.slice(0, 3).forEach((x, i) => rows.push({ code: S.code, pos: i + 1, s: x.st, m: x.m }));
    }
    h += table('subjectToppers', [
      { key: 'code', label: 'Subject', get: r => r.code }, { key: 'sn', label: 'Subject name', get: r => subjName(r.code) }, { key: 'pos', label: 'Position', num: 1 },
      { key: 'usn', label: 'USN', get: r => r.s.usn }, { key: 'name', label: 'Name', get: r => r.s.name },
      { key: 'cia', label: 'CIA', num: 1, get: r => r.m.cia }, { key: 'see', label: 'SEE', num: 1, get: r => r.m.see }, { key: 'total', label: 'Total', num: 1, get: r => r.m.total },
    ], rows, { noun: 'rows', sheet: 'Subject toppers', onRow: r => openStudent(r.s) });
    return h;
  };

  V.groups = function () {
    const mk = key => {
      const m = {};
      for (const s of R.students) { const k = s[key]; (m[k] = m[k] || []).push(s); }
      return Object.entries(m).map(([k, ss]) => {
        const p = ss.filter(s => s.pass), sg = p.map(s => s.sgpa).filter(v => v != null);
        return { name: k, n: ss.length, passed: p.length, failed: ss.length - p.length, passPct: ss.length ? +(p.length / ss.length * 100).toFixed(1) : 0,
          avg: sg.length ? +(sg.reduce((a, b) => a + b, 0) / sg.length).toFixed(2) : null, top: sg.length ? Math.max(...sg) : null,
          aplus: ss.filter(s => s.grade === 'A+' || s.grade === 'O').length };
      });
    };
    const cols = [{ key: 'name', label: 'Group' }, { key: 'n', label: 'Students', num: 1 }, { key: 'passed', label: 'Passed', num: 1 }, { key: 'failed', label: 'Failed', num: 1 },
      { key: 'passPct', label: 'Pass %', num: 1, dec: 1 }, { key: 'avg', label: 'Avg SGPA', num: 1, dec: 2 }, { key: 'top', label: 'Top SGPA', num: 1, dec: 2 }, { key: 'aplus', label: 'O / A+', num: 1 }];
    const G = mk('group'), M = mk('major');
    return `<h2>Specialisation groups</h2><div class="note">Groups are worked out from the elective subjects each student took: subjects taken by almost everyone (≥ ${rules.commonPct}%) are treated as common, and the rest are grouped by the area digit in the code (1 Marketing, 2 Entrepreneurship, 3 Finance, 4 Operations, 5 Analytics, 6 HR). The area with more subjects is listed first (major). You can change any subject's area in <a href="#" data-view="master">Subject names & rules</a>.</div>
    <div class="grid g2"><div class="card"><h3>Average SGPA by major</h3>${hbars(M.filter(x => x.avg != null).sort((a, b) => b.avg - a.avg).map(x => ({ label: x.name, v: x.avg, text: fmt(x.avg, 2), max: 10, tip: `${x.name}: avg SGPA ${x.avg}, ${x.n} students, pass ${x.passPct}%` })), { max: 10 })}</div>
    <div class="card"><h3>Students by group</h3>${hbars(G.sort((a, b) => b.n - a.n).map(x => ({ label: x.name, v: x.n, go: 'students|group|' + x.name })))}</div></div>
    <h3>By major (first area)</h3>${table('majors', cols, M, { noun: 'majors', sheet: 'Majors', sort: 'n', dir: -1, onRow: r => go('students', { group: '', q: '', res: '', major: r.name }) })}
    <h3 style="margin-top:18px">By full group</h3>${table('groupsT', cols, G, { noun: 'groups', sheet: 'Groups', sort: 'n', dir: -1, onRow: r => go('students', { group: r.name, major: '' }) })}`;
  };

  V.ciasee = function () {
    const subs = Object.values(R.subjects).filter(s => s.ciaPct != null && s.seePct != null).sort((a, b) => b.gap - a.gap);
    const hiCiaFail = [];
    for (const s of R.students) for (const m of s.marks) if (m.status === 'SEE' && m.cia != null && m.cia >= m.ciaMax * 0.6) hiCiaFail.push({ s, m });
    return `<h2>CIA vs SEE</h2><p class="sub">Compares internal (CIA) and semester-end (SEE) performance as a percentage of each component's maximum. A large positive gap means students score much better internally than in the final exam.</p>
    <div class="card">${pairbars(subs.map(s => ({ label: s.code, full: subjLabel(s.code), a: s.ciaPct, b: s.seePct })))}</div>
    ${table('ciasee', [{ key: 'code', label: 'Code' }, { key: 'sn', label: 'Subject', get: s => subjName(s.code) }, { key: 'appeared', label: 'Students', num: 1 },
      { key: 'ciaPct', label: 'Avg CIA %', num: 1, dec: 1 }, { key: 'seePct', label: 'Avg SEE %', num: 1, dec: 1 }, { key: 'gap', label: 'Gap (pts)', num: 1, dec: 1 }, { key: 'passPct', label: 'Pass %', num: 1, dec: 1 }],
      subs, { noun: 'subjects', sheet: 'CIA vs SEE', sort: 'gap', dir: -1 })}
    <h3 style="margin-top:20px">Good CIA (≥ 60%) but failed SEE</h3>
    ${table('hiCia', [{ key: 'usn', label: 'USN', get: r => r.s.usn }, { key: 'name', label: 'Name', get: r => r.s.name }, { key: 'code', label: 'Subject', get: r => r.m.code },
      { key: 'cia', label: 'CIA', num: 1, get: r => r.m.cia }, { key: 'see', label: 'SEE', num: 1, get: r => r.m.see }], hiCiaFail, { noun: 'entries', sheet: 'High CIA failed SEE', onRow: r => openStudent(r.s) })}`;
  };

  V.master = function () {
    const inData = R ? Object.keys(R.subjects) : [];
    const list = [...new Set(inData.concat(Object.keys(master)))].sort((a, b) => (inData.includes(b) - inData.includes(a)) || a.localeCompare(b));
    const areas = Object.values(A.AREAS).concat(['Other']); const dis = canEdit() ? '' : 'disabled';
    const tab = U('master', { tab: 'faculty' }).tab || 'faculty', shown = list.filter(c => ui.masterOnly === false || !R || inData.includes(c));
    const bar = `<div class="filters">${canEdit() ? '<button class="btn small" id="btnImpMaster">Import names & faculty from Excel/CSV</button>' : ''}<button class="btn small" id="btnExpMaster">Export subject & faculty list</button>
      <label><input type="checkbox" id="onlyData" ${ui.masterOnly !== false ? 'checked' : ''}> Only subjects in the loaded results</label>
      <input type="file" id="fileMaster" accept=".xlsx,.xls,.csv" hidden></div>`;
    const head = `<h2>Subject names & rules</h2><div class="seg noprint" style="margin:8px 0 16px">${[['faculty', 'Faculty by section'], ['names', 'Subject names'], ['rules', 'Pass rules']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-seg="master|tab|${k}">${l}</button>`).join('')}</div>`;
    if (tab === 'faculty') return head + facultyCard(shown, dis, bar);
    if (tab === 'rules') return `${head}
    <div class="card"><h3>Pass rules</h3><p class="sub">From the handbook: at least 40% in CIA to be eligible for SEE, and at least 40% in SEE to pass. Grade point = total ÷ 10, rounded up to the next 0.5.</p>
      <div class="filters">
      <label>CIA max <input type="number" ${dis} class="inl n" data-rule="ciaMax" value="${rules.ciaMax}"></label>
      <label>SEE max <input type="number" ${dis} class="inl n" data-rule="seeMax" value="${rules.seeMax}"></label>
      <label>Min CIA % <input type="number" ${dis} class="inl n" data-rule="ciaMinPct" value="${rules.ciaMinPct}"></label>
      <label>Min SEE % <input type="number" ${dis} class="inl n" data-rule="seeMinPct" value="${rules.seeMinPct}"></label>
      <label>"Common subject" if taken by ≥ % <input type="number" ${dis} class="inl n" data-rule="commonPct" value="${rules.commonPct}"></label></div>
      <h3 style="margin-top:16px">Research insight thresholds</h3><div class="filters">
      <label>Slow learner below % marks <input type="number" ${dis} class="inl n" data-rule="slowPct" value="${rules.slowPct}"></label>
      <label>Advanced learner from % marks <input type="number" ${dis} class="inl n" data-rule="advPct" value="${rules.advPct}"></label>
      <label>Borderline SEE margin (marks) <input type="number" ${dis} class="inl n" data-rule="borderline" value="${rules.borderline}"></label></div>
      <h3 style="margin-top:16px">Outcome attainment (NAAC 2.6.2 / NBA)</h3><div class="filters">
      <label>Target: % of max marks <input type="number" ${dis} class="inl n" data-rule="attTarget" value="${rules.attTarget}"></label>
      <label>Level 1 from % of students <input type="number" ${dis} class="inl n" data-rule="attL1" value="${rules.attL1}"></label>
      <label>Level 2 from <input type="number" ${dis} class="inl n" data-rule="attL2" value="${rules.attL2}"></label>
      <label>Level 3 from <input type="number" ${dis} class="inl n" data-rule="attL3" value="${rules.attL3}"></label>
      <label>CIA weight % <input type="number" ${dis} class="inl n" data-rule="attCiaW" value="${rules.attCiaW}"></label>
      <label>Target level <input type="number" step="0.1" ${dis} class="inl n" data-rule="attGoal" value="${rules.attGoal}"></label></div></div>`;
    return `${head}
    <div class="card"><h3>Subjects</h3><p class="sub">Names are shared with every user of the system.${canEdit() ? '' : ' Only Admin and Exam cell users can change them.'} Codes from the 2026-28 handbook are pre-filled; this result sheet uses the older 23MBA codes, so type their names once (or import an Excel/CSV with columns <b>Code</b>, <b>Name</b>, <b>Section</b> and <b>Faculty</b>; a subject can have one row per section).</p>
      ${bar}
      <div class="tablewrap"><table><thead><tr><th>Code</th><th>Subject name</th><th>Area</th><th class="num">CIA max</th><th class="num">SEE max</th><th class="num">Students</th></tr></thead><tbody>
      ${shown.map(c => { const m = master[c] || {}; const S = R && R.subjects[c];
        return `<tr><td>${esc(c)}</td><td><input ${dis} class="inl" data-m="${esc(c)}|name" value="${esc(m.name || '')}" placeholder="Subject name"></td>
        <td><select ${dis} class="inl" data-m="${esc(c)}|area">${areas.map(a => `<option ${((m.area || A.areaOf(c)) === a) ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></td>
        <td class="num"><input ${dis} type="number" class="inl n" data-m="${esc(c)}|ciaMax" value="${m.ciaMax || ''}" placeholder="${rules.ciaMax}"></td>
        <td class="num"><input ${dis} type="number" class="inl n" data-m="${esc(c)}|seeMax" value="${m.seeMax || ''}" placeholder="${rules.seeMax}"></td>
        <td class="num">${S ? S.appeared : '<span class="muted">–</span>'}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  };

  // ---------- faculty by section (setup) ----------
  const W = window.RAWorkbook;
  const groupByOf = c => (master[c] || {}).groupBy;
  const cleanName = v => String(v || '').replace(/[;|\n]+/g, ', ').replace(/\s+/g, ' ').trim();
  const splitNames = v => String(v || '').split(/\s+&\s+|\s*\/\s*/).map(x => x.trim()).filter(Boolean);
  const facNames = () => [...new Set(Object.values(master).flatMap(m => { const f = W.parseFaculty(m && m.faculty); return [f.all, ...Object.values(f.by)].flatMap(splitNames); }))].sort((a, b) => a.localeCompare(b));
  // the sections (or batches) a subject is taught in: from the results, plus any typed or added by hand
  function facSections(c) {
    const f = W.parseFaculty((master[c] || {}).faculty), S = R && R.subjects[c], mode = S ? W.groupMode(R, c, groupByOf(c)) : groupByOf(c) || 'class';
    const parts = S ? W.splitSubject(R, c, groupByOf(c)) : [], n = {}; let unknown = 0;
    for (const g of parts) if (g.letter) n[g.letter] = g.list.length; else if (g.key === 'zz') unknown += g.list.length;
    const oneBatch = mode === 'all' || (mode === 'batch' && parts.length && parts.every(g => !g.letter && g.key !== 'zz'));
    let letters = [...new Set([...Object.keys(n), ...Object.keys(f.by), ...((ui.facExtra || {})[c] || [])])];
    // sections not known for this subject: offer the batch's sections, or A, B and C, and keep them next to whatever is filled in
    if (!Object.keys(n).length && !oneBatch) { const known = R ? [...new Set(R.students.map(s => s.section).filter(Boolean))] : []; letters = [...new Set(letters.concat(known.length ? known : ['A', 'B', 'C']))]; }
    const need = Object.keys(n).length ? Object.keys(n) : Object.keys(f.by);
    letters.sort();
    const pick = (ui.facMode || {})[c];
    const one = oneBatch || (pick ? pick === 'one' : !!f.all && !Object.keys(f.by).length);
    const uniq = [...new Set(Object.values(f.by))], single = f.all || (uniq.length === 1 ? uniq[0] : '');
    return { f, mode, n, unknown, letters, one, oneBatch, single, missing: one ? !single : !need.length && !f.all || need.some(l => !(f.by[l] || f.all)) };
  }
  function facRow(c, dis) {
    const x = facSections(c), m = master[c] || {}, word = x.mode === 'batch' ? 'Batch' : 'Section';
    const box = (l, val, cap) => `<label class="fsec${val ? '' : ' none'}"><span><b>${esc(l)}</b>${cap ? `<i>${esc(cap)}</i>` : ''}</span><input ${dis} list="facList" maxlength="80" autocomplete="off" data-fac="${esc(c)}|${l.length > 1 && l.startsWith(word) ? l.slice(-1) : ''}" value="${esc(val)}" placeholder="Faculty name"></label>`;
    const total = R && R.subjects[c] ? R.subjects[c].appeared + ' students' : '';
    return `<div class="frow" data-frow="${esc(c)}"><div class="fsub"><b>${esc(subjName(c) || c)}</b><span class="muted">${subjName(c) ? esc(c) : 'Name not entered yet'}${total ? ' · ' + total : ''}</span>
        <select ${dis} class="inl" data-m="${esc(c)}|groupBy" aria-label="How ${esc(c)} is divided" title="Auto: core subjects use the class section, electives the specialisation batch">${[['', `Auto: ${{ class: 'class sections', batch: 'specialisation batches', all: 'all together' }[R && R.subjects[c] ? W.groupMode(R, c) : 'class']}`], ['class', 'Class sections'], ['batch', 'Specialisation batches'], ['all', 'All together']].map(([v, l]) => `<option value="${v}" ${(m.groupBy || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="fboxes">${x.one ? box('Everyone', x.single, total) : x.letters.map(l => box(`${word} ${l}`, x.f.by[l] || x.f.all, x.n[l] != null ? x.n[l] + ' students' : '')).join('')}</div>
      <div class="fact noprint">${dis ? '' : `${x.oneBatch ? '' : `<button class="btn small" data-facmode="${esc(c)}|${x.one ? 'sec' : 'one'}">${x.one ? 'Different per section' : 'Same for all'}</button>`}${x.one ? '' : `<button class="btn small" data-facadd="${esc(c)}">+ ${word}</button>`}`}</div>
      ${x.unknown && !x.one ? `<div class="fnote">${x.unknown} student${x.unknown === 1 ? ' has' : 's have'} no ${word.toLowerCase()} in the results yet.</div>` : ''}</div>`;
  }
  function facCount(codesShown) { const done = codesShown.filter(c => !facSections(c).missing).length; return `${done} of ${codesShown.length} subjects complete`; }
  function facultyCard(codesShown, dis, bar) {
    const f = U('facs', { show: 'all' }), rows = f.show === 'miss' ? codesShown.filter(c => facSections(c).missing) : codesShown;
    const noSec = R && R.students.filter(s => !s.section).length;
    return `<div class="card" id="facCard"><div class="cardh"><div><h3>Faculty by section</h3></div><div class="seg noprint">${[['all', 'All subjects'], ['miss', 'Not filled']].map(([k, l]) => `<button class="${(f.show || 'all') === k ? 'on' : ''}" data-seg="facs|show|${k}">${l}</button>`).join('')}</div></div>
      <p class="sub">Type who teaches each section. Names you have already used appear as suggestions, so each person is always spelled the same way. If two people share one section, type both with “&amp;” between them. Every box saves when you leave it. <b id="facCount">${facCount(codesShown)}</b></p>
      ${bar}
      ${noSec ? `<div class="warnline" style="margin-bottom:14px">${noSec === R.students.length ? 'These results do not say which section each student is in' : `${noSec} of ${R.students.length} students have no section`}. You can enter faculty now, but results can be split between them only after the sections are added: <a href="#" data-view="check">Data check → Fill missing student details</a>.</div>` : ''}
      <datalist id="facList">${facNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="flist">${rows.map(c => facRow(c, dis)).join('') || `<p class="muted">${codesShown.length ? 'Every subject has its faculty filled in.' : 'No subjects yet. Upload a result sheet first.'}</p>`}</div></div>`;
  }
  function setFaculty(c, letter, value) {
    const x = facSections(c), v = cleanName(value).replace(/^[A-Z]\s*:\s*/, '').slice(0, 80), next = { all: '', by: {} };
    if (!letter) next.all = v;   // one name for everybody replaces the section names
    else { for (const l of x.letters) { const cur = x.f.by[l] || x.f.all; if (cur) next.by[l] = cur; } if (v) next.by[letter] = v; else delete next.by[letter]; }
    const text = W.facultyText(next);
    if (text.length > 400) { toast('These names are too long to save together (400 letters for one subject). Please shorten them.', 'bad'); return null; }
    master[c] = master[c] || {};
    if (text) master[c].faculty = text; else delete master[c].faculty;
    return saveSubjects({ [c]: master[c] });
  }

  V.masterAfter = function () {
    if ($('#btnImpMaster')) $('#btnImpMaster').onclick = () => $('#fileMaster').click();
    if (!$('#fileMaster')) return;   // Pass rules tab
    $('#fileMaster').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      let n = 0; const changed = {};
      for (const sn of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' });
        const IS = { fac: /^(faculty|teacher|instructor|course\s*teacher|faculty\s*name)$/i, sec: /^(sec(tion)?\.?|batch|section\s*\/\s*batch)$/i, code: /^\d{2}[A-Z]{2,5}\d{3}[A-Z]?$/i };
        let fi = -1, si = -1, ni = -1, cur = null; const teach = {};
        for (const row of rows) {
          const cells = row.map(v => String(v).trim().replace(/\s+/g, ' '));
          const hf = cells.findIndex(v => IS.fac.test(v)); if (hf >= 0) { fi = hf; si = cells.findIndex(v => IS.sec.test(v)); ni = cells.findIndex(v => /^(subject\s*)?name$|^subject$|^subject\s*title$/i.test(v)); cur = null; continue; }
          const ci = cells.findIndex(v => IS.code.test(v));
          if (ci >= 0) {
            cur = cells[ci].toUpperCase();
            const name = ni >= 0 ? cells[ni] : cells.find((v, i) => i > ci && i !== fi && i !== si && /[A-Za-z]{3,}/.test(v) && !/^\d/.test(v));
            if (name) { master[cur] = Object.assign(master[cur] || {}, { name }); changed[cur] = master[cur]; }
          } else if (!cells.some(Boolean)) { cur = null; continue; }
          const fac = cur && fi >= 0 ? cells[fi] : '';   // a row without a code belongs to the subject above (merged cells)
          if (fac) { const sec = si >= 0 ? ((cells[si] || '').match(/(?:^|\s)([A-Z])$/i) || [])[1] : ''; (teach[cur] = teach[cur] || []).push(sec ? `${sec.toUpperCase()}: ${cleanName(fac)}` : fac); }
        }
        for (const c in teach) { const text = W.facultyText(W.parseFaculty(teach[c].join('; '))); if (text.length > 400) { toast(`${c}: the faculty names are too long and were not imported`, 'bad'); continue; } master[c] = Object.assign(master[c] || {}, { faculty: text }); changed[c] = master[c]; }
      }
      n = Object.keys(changed).length;
      if (!n) { toast('No subject codes were found in that file.', 'bad'); return; }
      saveSubjects(changed).then(() => toast(`Imported ${n} subject(s)`)); reanalyze(); render();
    };
    $('#btnExpMaster').onclick = () => {
      const codesAll = [...new Set((R ? Object.keys(R.subjects) : []).concat(Object.keys(master)))].sort();
      const ws = XLSX.utils.json_to_sheet(codesAll.flatMap(c => { const m = master[c] || {}, x = facSections(c), base = { Code: c, Name: m.name || '', Area: m.area || A.areaOf(c) }, max = { 'CIA max': m.ciaMax || '', 'SEE max': m.seeMax || '' };
        return x.one ? [Object.assign(base, { Section: '', Faculty: x.single }, max)] : x.letters.map(l => Object.assign({}, base, { Section: l, Faculty: x.f.by[l] || x.f.all }, max)); }));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Subjects'); XLSX.writeFile(wb, 'Subject list.xlsx');
    };
    $('#onlyData').onchange = e => { ui.masterOnly = e.target.checked; render(); };
  };

  // ---------- exam office ----------
  const aggregateMax = () => { const s = R.students[0]; return s ? s.marks.reduce((a, m) => a + (m.ciaMax || 0) + (m.seeMax || 0), 0) : 0; };
  const numIn = (v, k, val, label, w) => `<label>${label} <input type="number" min="0" class="inl n" data-ui="${v}|${k}" value="${esc(val)}" ${w ? `style="width:${w}px"` : ''}></label>`;
  V.exam = function () {
    const f = U('exam', { tab: 'reappear' }); if (!f.tab) f.tab = 'reappear';
    const tabs = [['reappear', 'Re-appear planner'], ['grace', 'Grace-mark simulator'], ['reval', 'Revaluation candidates'], ['special', 'Absent / not eligible / malpractice']];
    let h = `<h2>Exam office</h2><p class="sub">Tools for the examination department: supplementary-exam planning, moderation decisions, revaluation and special cases.</p>
      <div class="seg noprint" style="margin-bottom:16px">${tabs.map(([k, l]) => `<button class="${f.tab === k ? 'on' : ''}" data-seg="exam|tab|${k}">${l}</button>`).join('')}</div>`;
    if (f.tab === 'reappear') {
      const P = A.reappear(R), entries = P.subjects.reduce((a, x) => a + x.total, 0);
      h += `<div class="tiles">${tile('Students to re-appear', P.byCount.reduce((a, b) => a + b, 0), `${P.byCount[0]} in 1 paper · ${P.byCount[1]} in 2 · ${P.byCount[2]} in 3+`, 'failed')}
        ${tile('Papers to schedule', P.subjects.length, `${entries} candidate entries`)}${tile('Exam days needed', P.days, 'so no student has two papers on one day')}
        ${tile('Clashing paper pairs', P.clashes.length, 'pairs that share a student')}</div>
      <div class="split"><div class="card"><h3>Papers and suggested exam day</h3>
        <div class="note" style="margin-bottom:10px">Days are numbered 1, 2, 3… Papers on the same day never share a student. Papers with the most candidates come first. Students not eligible for SEE (low CIA) may have to repeat CIA under your rules before they can sit the paper.</div>
        ${table('reapSub', [{ key: 'day', label: 'Day', num: 1 }, { key: 'code', label: 'Code' }, { key: 'name', label: 'Subject', get: x => subjName(x.code) },
          { key: 'total', label: 'Candidates', num: 1 }, { key: 'SEE', label: 'Failed SEE', num: 1 }, { key: 'AB', label: 'Absent', num: 1 }, { key: 'NSAR', label: 'Low CIA', num: 1 }, { key: 'NE', label: 'Malpractice', num: 1 }],
          P.subjects, { noun: 'papers', sheet: 'Re-appear papers', sort: 'day', dir: 1, onRow: x => go('failed', { mode: 'entry', code: x.code }) })}</div>
      <div class="card"><h3>Papers that cannot be on the same day</h3>${P.clashes.length ? table('reapClash', [{ key: 'a', label: 'Paper A' }, { key: 'b', label: 'Paper B' }, { key: 'n', label: 'Shared students', num: 1 }],
          P.clashes, { noun: 'pairs', sheet: 'Clashes', sort: 'n', dir: -1 }) : '<p class="muted">No student re-appears in more than one paper, so all papers can be held on one day.</p>'}</div></div>
      <div class="card"><h3>Candidate list (hall tickets / attendance sheet)</h3>${table('reapList', [{ key: 'day', label: 'Day', num: 1 }, { key: 'code', label: 'Code' }, { key: 'sn', label: 'Subject' },
          { key: 'usn', label: 'USN' }, { key: 'name', label: 'Name' }, { key: 'reason', label: 'Reason' }, { key: 'cia', label: 'CIA', num: 1 }, { key: 'see', label: 'SEE', num: 1 }],
          P.subjects.flatMap(x => x.students.map(e => ({ day: x.day, code: x.code, sn: subjName(x.code), usn: e.st.usn, name: e.st.name, reason: A.REASON[e.m.status], cia: e.m.cia, see: e.m.see, st: e.st }))),
          { noun: 'candidates', sheet: 'Re-appear candidates', sort: 'day', dir: 1, onRow: r => openStudent(r.st) })}</div>`;
    } else if (f.tab === 'grace') {
      const agg = aggregateMax();
      if (f.g == null || f.g === '') f.g = 5; if (f.G == null || f.G === '') f.G = Math.max(1, Math.round(agg / 100));
      const M = A.moderation(R, +f.g, +f.G);
      h += `<div class="warnline" style="margin-bottom:14px">Simulation only: nothing here changes the saved results. Apply grace marks only as allowed by your university's ordinance and the result-moderation committee's decision.</div>
      <div class="card noprint"><h3>Grace-mark policy to test</h3><div class="filters">${numIn('exam', 'g', f.g, 'Most grace marks in one subject')}${numIn('exam', 'G', f.G, 'Most grace marks in all subjects together')}
        <span class="muted">Total maximum marks per student: ${agg}. 1% of that is ${Math.round(agg / 100)}, a common limit in university ordinances.</span></div>
        <p class="muted" style="font-size:12.5px;margin:6px 0 0">Only SEE failures can be moderated. Students absent, not eligible (low CIA) or in malpractice cases are never cleared by grace marks.</p></div>
      <div class="tiles">${tile('Pass % now', M.before.toFixed(2) + '%')}${tile('Pass % after grace', M.after.toFixed(2) + '%', `+${(M.after - M.before).toFixed(2)} points`)}
        ${tile('Students who would pass', M.cleared.length, `${M.graceUsed} grace marks in all`)}${tile('Helped only in part', M.partial.length, 'still fail at least one subject')}</div>
      <div class="split"><div class="card"><h3>Students who would pass</h3>${table('graceOk', [{ key: 'usn', label: 'USN', get: c => c.st.usn }, { key: 'name', label: 'Name', get: c => c.st.name },
          { key: 'subs', label: 'Grace per subject', wrap: true, get: c => c.items.map(x => `${x.m.code} +${x.short} (SEE ${x.m.see} → ${x.m.see + x.short})`).join(', ') },
          { key: 'grace', label: 'Total grace', num: 1, get: c => c.grace }], M.cleared, { noun: 'students', sheet: 'Grace - would pass', sort: 'grace', dir: 1, onRow: c => openStudent(c.st) })}</div>
        <div class="card"><h3>Effect on subject pass %</h3>${table('graceSub', [{ key: 'code', label: 'Code' }, { key: 'name', label: 'Subject', get: x => subjName(x.code) },
          { key: 'before', label: 'Pass % now', num: 1, dec: 2 }, { key: 'after', label: 'After', num: 1, dec: 2 }, { key: 'gain', label: 'Students cleared', num: 1 }], M.subjects, { noun: 'subjects', sheet: 'Grace - by subject', sort: 'gain', dir: -1 })}</div></div>
      ${M.partial.length ? `<div class="card"><h3>Helped only in part</h3>${table('gracePart', [{ key: 'usn', label: 'USN', get: c => c.st.usn }, { key: 'name', label: 'Name', get: c => c.st.name },
          { key: 'subs', label: 'Could be cleared', wrap: true, get: c => c.items.map(x => `${x.m.code} (+${x.short})`).join(', ') }, { key: 'why', label: 'Why they still fail', wrap: true, get: c => c.reason }],
          M.partial, { noun: 'students', sheet: 'Grace - partial', onRow: c => openStudent(c.st) })}</div>` : ''}`;
    } else if (f.tab === 'reval') {
      const B = I.borderline, rows = B.justFailed.map(b => Object.assign({ kind: 'Failed SEE by ' + b.short }, b));
      const bounds = [40, 50, 55, 60, 70, 80, 90];
      const near = R.students.filter(s => s.pass && s.pct != null).map(s => { const nx = bounds.find(x => x > s.pct); if (nx == null) return null;
        const maxT = s.marks.reduce((a, m) => a + (m.ciaMax || 0) + (m.seeMax || 0), 0); return { st: s, next: A.pctClass(nx), need: Math.ceil((nx - s.pct) / 100 * maxT - 1e-9) }; })
        .filter(x => x && x.need <= rules.borderline);
      h += `<div class="note">Students most likely to apply for revaluation or photocopy of answer scripts, so the exam office can plan for them. <b>Near a pass</b>: SEE within ${rules.borderline} marks of the pass mark. <b>Near the next class</b>: passed, and ≤ ${rules.borderline} marks in all short of the next class (for example Distinction).</div>
      <div class="tiles">${tile('Near a pass', rows.length, `SEE short by ≤ ${rules.borderline}`)}${tile('Near the next class', near.length, 'students')}</div>
      <div class="grid g2"><div class="card"><h3>Near a pass</h3>${table('revFail', [{ key: 'usn', label: 'USN', get: r => r.st.usn }, { key: 'name', label: 'Name', get: r => r.st.name }, { key: 'code', label: 'Subject', get: r => r.m.code },
          { key: 'see', label: 'SEE', num: 1, get: r => r.m.see }, { key: 'short', label: 'Short by', num: 1 }], rows, { noun: 'entries', sheet: 'Revaluation - near pass', sort: 'short', dir: 1, onRow: r => openStudent(r.st) })}</div>
        <div class="card"><h3>Near the next class</h3>${table('revGrade', [{ key: 'usn', label: 'USN', get: r => r.st.usn }, { key: 'name', label: 'Name', get: r => r.st.name },
          { key: 'pct', label: '% marks', num: 1, dec: 2, get: r => r.st.pct }, { key: 'cls', label: 'Now', get: r => r.st.classDesc || A.pctClass(r.st.pct) }, { key: 'next', label: 'Next class' },
          { key: 'need', label: 'Marks needed', num: 1 }], near, { noun: 'students', sheet: 'Revaluation - near class', sort: 'need', dir: 1, onRow: r => openStudent(r.st) })}</div></div>`;
    } else {
      const f2 = U('exam'); f2.st = f2.st || '';
      const all = R.students.flatMap(s => s.marks.filter(m => ['AB', 'NSAR', 'NE', 'NODATA'].includes(m.status)).map(m => ({ st: s, m })));
      const cnt = k => all.filter(x => x.m.status === k).length;
      h += `<div class="tiles">${['AB', 'NSAR', 'NE', 'NODATA'].map(k => `<div class="tile click" data-seg="exam|st|${f2.st === k ? '' : k}" ${f2.st === k ? 'style="border-color:rgba(15,138,108,.6)"' : ''}><div class="k">${esc(A.REASON[k])}</div><div class="v">${cnt(k)}</div><div class="d">${f2.st === k ? 'showing only these · click to show all' : 'click to filter'}</div></div>`).join('')}</div>
      <div class="card">${table('special', [{ key: 'usn', label: 'USN', get: x => x.st.usn }, { key: 'name', label: 'Name', get: x => x.st.name }, { key: 'code', label: 'Subject', get: x => x.m.code },
        { key: 'sn', label: 'Subject name', get: x => subjName(x.m.code) }, { key: 'cia', label: 'CIA', num: 1, get: x => x.m.cia }, { key: 'see', label: 'SEE', num: 1, get: x => x.m.see },
        { key: 'why', label: 'Case', get: x => A.REASON[x.m.status] }], all.filter(x => !f2.st || x.m.status === f2.st), { noun: 'entries', sheet: 'Special cases', onRow: x => openStudent(x.st) })}</div>`;
    }
    return h;
  };

  // ---------- faculty ----------
  const facultyOf = code => (master[code] && master[code].faculty) || '';
  // every subject split by section / batch, with who taught it and that section's own result
  function teachingRows() {
    const out = [];
    for (const S of Object.values(R.subjects)) {
      const raw = facultyOf(S.code), f = W.parseFaculty(raw);
      for (const g of W.splitSubject(R, S.code, groupByOf(S.code))) {
        const whole = W.facultyFor(raw, ''), named = g.letter ? W.facultyFor(raw, g.letter) : f.all || (new Set(Object.values(f.by)).size === 1 ? whole : '');
        const fac = named || (raw && !g.letter ? 'Section not known' : 'Not assigned'), e = g.list, tot = e.map(x => x.m.total).filter(v => v != null);
        const passed = e.filter(x => x.m.pass).length, at = A.attainment({ rules: R.rules, subjects: { x: { code: S.code, entries: e } } })[S.code];
        out.push({ S, code: S.code, fac, names: named ? splitNames(named) : [fac], label: g.label || (g.key === 'zz' ? 'Section not given' : ''), n: e.length, passed, failed: e.length - passed, passPct: +(passed / e.length * 100).toFixed(2),
          avg: tot.length ? +(tot.reduce((a, b) => a + b, 0) / tot.length).toFixed(1) : null, max: tot.length ? Math.max(...tot) : null, att: at.direct, e,
          diff: tot.length && S.avgTotal != null ? +(tot.reduce((a, b) => a + b, 0) / tot.length - S.avgTotal).toFixed(1) : null });
      }
    }
    return out;
  }
  const NOBODY = new Set(['Not assigned', 'Section not known']);
  function facultyRows(T) {
    const by = {};
    for (const t of T) for (const fac of t.names) {
      const g = by[fac.toLowerCase()] = by[fac.toLowerCase()] || { fac, codes: new Set(), classes: {}, entries: 0, passed: 0, sum: 0, n: 0, pi: 0, att: [], low: new Set() };
      g.codes.add(t.code); (g.classes[t.code] = g.classes[t.code] || []).push(t.label); g.entries += t.n; g.passed += t.passed;
      for (const x of t.e) { if (x.m.total != null) { g.sum += x.m.total / ((x.m.ciaMax + x.m.seeMax) || 100) * 100; g.n++; } g.pi += x.m.pass ? (x.m.gp || 0) * 10 : 0; }
      if (t.att != null) g.att.push(t.att); if (I.subjects[t.code].health === 'Low') g.low.add(t.code);
    }
    return Object.values(by).map(g => ({ fac: g.fac, codes: [...g.codes], teaches: Object.entries(g.classes).map(([c, l]) => { const k = l.filter(Boolean).map(x => x.replace(/^Section /, '')); return c + (k.length ? ` (${k.join(', ')})` : ''); }).join(' · '), subjects: g.codes.size, entries: g.entries, passPct: +(g.passed / g.entries * 100).toFixed(2),
      avg: g.n ? +(g.sum / g.n).toFixed(1) : null, pi: +(g.pi / g.entries).toFixed(1), att: g.att.length ? +(g.att.reduce((a, b) => a + b, 0) / g.att.length).toFixed(2) : null, low: g.low.size }));
  }
  const teachingTable = (id, T, noSubject) => table(id, (noSubject ? [] : [{ key: 'code', label: 'Code' }, { key: 'name', label: 'Subject', get: t => subjName(t.code) }]).concat([
    { key: 'label', label: 'Section / batch', get: t => t.label || 'All' }, { key: 'fac', label: 'Faculty', html: t => NOBODY.has(t.fac) ? `<span class="muted">${t.fac}</span>` : esc(t.fac) },
    { key: 'n', label: 'Students', num: 1 }, { key: 'passed', label: 'Passed', num: 1 }, { key: 'failed', label: 'Failed', num: 1, html: t => t.failed ? `<span class="cellbad">${t.failed}</span>` : '0' }, { key: 'passPct', label: 'Pass %', num: 1, dec: 1 },
    { key: 'avg', label: 'Average', num: 1, dec: 1 }, { key: 'diff', label: 'vs subject', num: 1, html: t => t.diff == null ? '–' : `${t.diff > 0 ? '+' : ''}${t.diff.toFixed(1)}` }, { key: 'max', label: 'Highest', num: 1 }, { key: 'att', label: 'Attainment', num: 1, dec: 2 }]),
    T, { noun: 'rows', sheet: 'Section-wise result', sort: noSubject ? 'label' : 'code', dir: 1, onRow: noSubject ? null : t => go('subjects', { sel: t.code }) });
  V.faculty = function () {
    const T = teachingRows(), rows = facultyRows(T), named = rows.filter(r => !NOBODY.has(r.fac)), lost = T.filter(t => t.fac === 'Section not known').length;
    let h = `<h2>Faculty report</h2><p class="sub">Each faculty member's own sections only, for course review and the academic performance record. Enter who teaches what in <a href="#" data-view="master">Subject names & rules</a>.</p>`;
    if (lost) h += `<div class="warnline" style="margin-bottom:14px">${lost} subject group(s) have faculty entered per section, but their students have no section in the results, so they are listed as “Section not known”. Add the sections in <a href="#" data-view="check">Data check</a>.</div>`;
    if (!named.length && !lost) h += `<div class="warnline" style="margin-bottom:14px">No faculty names are entered yet, so every subject is listed under "Not assigned". Add them once in Subject names & rules (or import an Excel/CSV with columns Code, Name, Faculty).</div>`;
    if (named.length) h += `<div class="card"><h3>Pass % by faculty</h3>${caps(named.sort((a, b) => b.passPct - a.passPct).slice(0, 12).map(r => ({ label: r.fac, v: r.passPct, text: r.passPct.toFixed(0) + '%', tip: `${r.fac}: ${r.passPct}% pass in ${r.subjects} subject(s)` })), true)}</div>`;
    h += `<div class="card">${table('faculty', [{ key: 'fac', label: 'Faculty' }, { key: 'subjects', label: 'Subjects', num: 1 }, { key: 'teaches', label: 'Subjects and sections', wrap: true, html: r => NOBODY.has(r.fac) ? '<span class="muted">Listed under “Section by section” below</span>' : esc(r.teaches) },
        { key: 'entries', label: 'Students', num: 1 }, { key: 'passPct', label: 'Pass %', num: 1, dec: 2 }, { key: 'avg', label: 'Avg % marks', num: 1, dec: 1 },
        { key: 'pi', label: 'Perf. index', num: 1, dec: 1 }, { key: 'att', label: 'Attainment (0–3)', num: 1, dec: 2 }, { key: 'low', label: 'Low-health subjects', num: 1 }],
        rows, { noun: 'faculty', sheet: 'Faculty report', sort: 'passPct', dir: -1 })}</div>
      <div class="card"><h3>Section by section</h3><p class="sub">“vs subject” compares the section's average with the average of everyone who took the subject.</p>${teachingTable('facSub', T)}</div>`;
    return h;
  };

  // ---------- official report (print) ----------
  V.report = function () {
    const S = R.students, n = S.length, pass = S.filter(s => s.pass).length, M = R.meta, AT = A.attainment(R), P = A.reappear(R);
    const r = resultList.find(x => x.id === currentId) || {};
    const subs = Object.values(R.subjects).sort((a, b) => a.code.localeCompare(b.code));
    const cnt = k => S.reduce((a, s) => a + s.marks.filter(m => m.status === k).length, 0);
    const order = ['Outstanding', 'First Class Exemplary', 'First Class Distinction', 'First Class', 'Higher Second Class', 'Second Class', 'Pass Class', 'Fail / Re-appear'];
    const top = S.filter(s => s.pass).slice().sort((a, b) => (b.sgpa || 0) - (a.sgpa || 0) || b.pct - a.pct).slice(0, 5);
    const worst = subs.slice().sort((a, b) => a.passPct - b.passPct)[0];
    const notMet = subs.filter(x => AT[x.code].direct != null && !AT[x.code].met);
    const gaps = subs.filter(x => x.gap != null && x.gap > 15);
    const obs = [
      `Overall pass percentage is ${(pass / n * 100).toFixed(2)}% (${pass} of ${n} students passed every subject).`,
      worst && worst.passPct < 100 ? `Lowest subject pass rate: ${subjLabel(worst.code)}, ${worst.passPct.toFixed(1)}%.` : 'Every subject has a 100% pass rate.',
      notMet.length ? `Course attainment is below the target level (${rules.attGoal}) in ${notMet.length} subject(s): ${notMet.map(x => x.code).join(', ')}.` : `Course attainment meets the target level (${rules.attGoal}) in every subject.`,
      gaps.length ? `Internal (CIA) marks are more than 15 points above SEE marks in ${gaps.map(x => x.code).join(', ')}; internal assessment there may need review.` : '',
      `${I.learners.slow.length} slow learners need remedial support; ${I.learners.advanced.length} advanced learners can be given enrichment activities.`,
      P.subjects.length ? `${P.byCount.reduce((a, b) => a + b, 0)} students will re-appear in ${P.subjects.length} paper(s), needing at least ${P.days} exam day(s).` : '',
    ].filter(Boolean);
    const T = (head, rows, numFrom) => `<table class="rt"><thead><tr>${head.map((x, i) => `<th class="${i >= numFrom ? 'num' : ''}">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(rw => `<tr>${rw.map((x, i) => `<td class="${i >= numFrom ? 'num' : ''}">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    let h4 = 0; const no = () => ++h4, teach = teachingRows().sort((a, b) => a.code.localeCompare(b.code));
    return `<div class="cardh noprint"><div><h2>Official result analysis report</h2><p class="sub" style="margin:0">Ready to print or save as PDF, with signature blocks. Type remarks in the box before printing (remarks are not saved).</p></div>
      <button class="btn primary" data-print>Print / Save as PDF</button></div>
    <div class="paper">
      <div class="ph"><div class="inst">${esc(M.institution || 'Institution')}</div><div class="rt-title">Result Analysis Report</div>
        <div class="rt-meta">${esc([M.program, M.semester && 'Semester ' + M.semester, M.examType, M.examYear].filter(Boolean).join(' · '))}${r.batch ? ' · Batch ' + esc(r.batch) : ''}</div>
        <div class="rt-meta">Generated on ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}</div></div>
      <h4>${no()}. Summary</h4>${T(['Appeared', 'Passed', 'Failed', 'Pass %', 'Absent (entries)', 'Not eligible (entries)', 'Average SGPA', 'Highest SGPA'],
        [[n, pass, n - pass, (pass / n * 100).toFixed(2), cnt('AB'), cnt('NSAR'), fmt(I.sgpaStats.mean, 2), fmt(I.sgpaStats.max, 2)]], 0)}
      <h4>${no()}. Class / division</h4>${T(['Class', 'Students', '%'], order.filter(k => I.classes[k]).map(k => [k, I.classes[k], (I.classes[k] / n * 100).toFixed(2)]), 1)}
      <h4>${no()}. Subject-wise result</h4>${T(['#', 'Code', 'Subject', 'Faculty', 'Appeared', 'Passed', 'Failed', 'Pass %', 'Highest', 'Average', 'Attainment'],
        subs.map((x, i) => [i + 1, x.code, subjName(x.code) || '–', W.facultyFor(facultyOf(x.code), '') || '–', x.appeared, x.passed, x.appeared - x.passed, x.passPct.toFixed(2), fmt(x.max), fmt(I.subjects[x.code].stats.mean, 1), fmt(AT[x.code].direct, 2)]), 4)}
      ${teach.some(t => !NOBODY.has(t.fac)) ? `<h4>${no()}. Section and faculty-wise result</h4>${T(['Code', 'Subject', 'Section / batch', 'Faculty', 'Students', 'Passed', 'Failed', 'Pass %', 'Average'], teach.map(t => [t.code, subjName(t.code) || '–', t.label || 'All', t.fac, t.n, t.passed, t.failed, t.passPct.toFixed(2), fmt(t.avg, 1)]), 4)}` : ''}
      <h4>${no()}. Toppers</h4>${T(['Rank', 'USN', 'Name', 'SGPA', '% marks'], top.map((s, i) => [i + 1, s.usn, s.name, fmt(s.sgpa, 2), fmt(s.pct, 2)]), 3)}
      <h4>${no()}. Failures and learner levels</h4>${T(['Failed 1 subject', 'Failed 2 subjects', 'Failed 3 or more', 'Advanced learners', 'Average learners', 'Slow learners'],
        [P.byCount.concat([I.learners.advanced.length, I.learners.average.length, I.learners.slow.length])], 0)}
      <h4>${no()}. Observations</h4><ul class="obs">${obs.map(o => `<li>${esc(o)}</li>`).join('')}</ul>
      <h4>${no()}. Remarks / action taken</h4><div class="remarks" contenteditable="true" spellcheck="true" aria-label="Remarks"></div>
      <div class="sigs">${['Prepared by', 'Exam Coordinator', 'HOD / Dean', 'Controller of Examinations', 'Director / Principal'].map(x => `<div><span></span>${x}</div>`).join('')}</div>
    </div>`;
  };

  // ---------- outcome attainment (Research insights tab) ----------
  function attainmentTab() {
    const AT = A.attainment(R), rows = Object.values(R.subjects).map(S => Object.assign({ S }, AT[S.code])), met = rows.filter(x => x.met).length;
    const lvTag = v => v == null ? '–' : `<span class="pill ${v >= 2.5 ? 'good' : v >= rules.attGoal ? 'blue' : v >= 1 ? 'warn' : 'bad'}">${(+v).toFixed(2).replace(/\.00$/, '')}</span>`;
    return `<div class="note">Course-level <b>direct attainment</b>, as used for NAAC 2.6.2 / NBA outcome reports. For CIA and SEE separately: the share of students scoring at least <b>${rules.attTarget}%</b> gives a level: ≥ ${rules.attL3}% of students → 3, ≥ ${rules.attL2}% → 2, ≥ ${rules.attL1}% → 1, below → 0. Direct attainment = CIA level × ${rules.attCiaW}% + SEE level × ${100 - rules.attCiaW}%. The target is level ${rules.attGoal}. Absent or not-eligible students count as not reaching the target in SEE. All of these settings are in <a href="#" data-go="master|tab|rules">Subject names & rules</a>. This is attainment for the whole course; it does not split marks by individual course outcome.</div>
      <div class="tiles">${tile('Subjects meeting target', `${met} / ${rows.length}`, `target level ${rules.attGoal}`)}${tile('Average attainment', fmt(rows.reduce((a, x) => a + (x.direct || 0), 0) / rows.length, 2), 'out of 3')}
        ${tile('Below target', rows.length - met, 'need an action plan')}</div>
      <div class="card"><h3>Attainment level by subject</h3>${caps(rows.slice().sort((a, b) => a.direct - b.direct).map(x => ({ label: x.S.code.replace(/^\d{2}[A-Z]+/, ''), v: Math.max(x.direct || 0, 0.15), text: fmt(x.direct, 1), cls: x.met ? undefined : 'cbad', tip: `${subjLabel(x.S.code)}: ${fmt(x.direct, 2)} (CIA level ${x.ciaLv}, SEE level ${x.seeLv})` })))}</div>
      <div class="card">${table('attain', [{ key: 'code', label: 'Code', get: x => x.S.code }, { key: 'name', label: 'Subject', get: x => subjName(x.S.code) }, { key: 'fac', label: 'Faculty', get: x => W.facultyFor(facultyOf(x.S.code), '') },
        { key: 'n', label: 'Students', num: 1 }, { key: 'ciaPct', label: `CIA: % ≥ ${rules.attTarget}%`, num: 1, dec: 1 }, { key: 'ciaLv', label: 'CIA level', num: 1 },
        { key: 'seePct', label: `SEE: % ≥ ${rules.attTarget}%`, num: 1, dec: 1 }, { key: 'seeLv', label: 'SEE level', num: 1 },
        { key: 'direct', label: 'Direct attainment', num: 1, dec: 2, html: x => lvTag(x.direct) }, { key: 'met', label: 'Target met', get: x => x.met ? 'Yes' : 'No', html: x => x.met ? '<span class="pill good">✓ Yes</span>' : '<span class="pill bad">✕ No</span>' }],
        rows, { noun: 'subjects', sheet: 'Course attainment', sort: 'direct', dir: 1, onRow: x => go('subjects', { sel: x.S.code }) })}</div>`;
  }

  // ---------- student profile ----------
  function openStudent(s) {
    const box = $('#modalBox');
    box.innerHTML = `<div class="head"><div><h2>${esc(s.name || '(no name)')}</h2><div class="muted">${esc(s.usn)} · S.No ${fmt(s.sno)} · ${esc(s.group)}</div></div>
      <div><button class="btn small" data-print>Print</button> <button class="btn small" data-close>Close</button></div></div>
      <div class="kv"><div><span>Result</span><b>${s.pass ? 'Pass' : `Fail – ${s.failCount} subject(s)`}</b></div><div><span>SGPA</span><b>${fmt(s.sgpa, 2)}</b></div>
      <div><span>Grade</span><b>${esc(s.grade)}</b></div><div><span>% marks</span><b>${fmt(s.pct, 2)}%</b></div><div><span>Class</span><b style="font-size:13.5px">${esc(s.classDesc)}</b></div>
      <div><span>Rank</span><b>${s.rank || '–'}</b></div><div><span>Credits</span><b>${fmt(s.credits)}</b></div></div>
      ${s.fixed ? `<div class="note">↻ ${s.fixed} total(s) in the file did not equal CIA + SEE and were corrected; SGPA and grade were recalculated${s.sheetSgpa && s.sheetSgpa !== '-' ? ` (the file said SGPA ${esc(s.sheetSgpa)}${s.sheetGrade ? ', grade ' + esc(s.sheetGrade) : ''})` : ''}.</div>` : ''}
      <div class="tablewrap"><table><thead><tr><th>Code</th><th>Subject</th><th class="num">CIA</th><th class="num">SEE</th><th class="num">Total</th><th class="num">Grade pt</th><th class="num">Credits</th><th class="num">Credit pts</th><th>Status</th></tr></thead>
      <tbody>${s.marks.map(m => `<tr><td>${esc(m.code)}</td><td>${esc(subjName(m.code))}</td><td class="num">${fmt(m.cia)}<span class="muted">/${m.ciaMax}</span></td><td class="num">${fmt(m.see)}<span class="muted">/${m.seeMax}</span></td>
        <td class="num">${m.fixed ? `<span class="pill blue" data-tip="Corrected: the file says ${m.fixed.total}, CIA + SEE = ${m.total}">↻ ${fmt(m.total)}</span>` : fmt(m.total)}</td><td class="num">${fmt(m.gp)}</td><td class="num">${fmt(m.cr)}</td><td class="num">${fmt(m.cp)}</td><td>${statusPill(m)} ${m.pass ? '' : `<span class="muted">${esc(A.REASON[m.status])}</span>`}</td></tr>`).join('')}</tbody></table></div>`;
    $('#modal').classList.add('on');
  }

  // ---------- file handling ----------
  // Add students to a list, joining rows for the same USN (e.g. a "Fail" sheet that repeats students from the main sheet).
  // Missing values are filled in; different values are reported and the first one is kept.
  function mergeStudents(into, list, issues, where) {
    const by = new Map(into.map(s => [s.usn, s])); let joined = 0;
    for (const s of list) {
      const old = s.usn && by.get(s.usn);
      if (!old) { into.push(s); if (s.usn) by.set(s.usn, s); continue; }
      joined++;
      for (const k of ['name', 'sno', 'sgpa', 'grade', 'totalCP', 'section', 'seat', 'gender', 'ug', 'major', 'minor']) if ((old[k] == null || old[k] === '') && s[k] != null && s[k] !== '') old[k] = s[k];
      for (const code of s.order) {
        const a = old.subjects[code], b = s.subjects[code];
        if (!a) { old.subjects[code] = b; old.order.push(code); continue; }
        for (const k in b) {
          if (a[k] == null) a[k] = b[k];
          else if (a[k] !== b[k]) issues.push({ type: 'warn', kind: 'conflict', field: k.replace(/Flag$/, ''), usn: s.usn, code, msg: `${where} gives ${k.toUpperCase()} ${b[k]}, the first sheet/file gives ${a[k]} - kept ${a[k]}` });
        }
      }
    }
    return joined;
  }
  // subject names and faculty (per section) from summary sheets such as "Subject Wise" and "Faculty Wise"
  function subjectInfo(rows) {
    const out = {}; let col = null, last = null;
    for (const row of rows) {
      const cells = row.map(v => String(v == null ? '' : v).trim().replace(/\s+/g, ' '));
      const ci = cells.findIndex(v => /^subject\s*code$/i.test(v));
      if (ci >= 0) { col = { code: ci, name: cells.findIndex((v, i) => i !== ci && /^subject(\s*name)?$/i.test(v)), fac: cells.findIndex(v => /^faculty(\s*name)?$/i.test(v)), sec: cells.findIndex(v => /^sec(tion)?\.?$/i.test(v)) }; last = null; continue; }
      if (!col) continue;
      const code = (cells[col.code] || '').toUpperCase();
      if (/^\d{2}[A-Z]{2,5}\d{3}[A-Z]?$/.test(code)) last = code; else if (code) { last = null; continue; }
      if (!last) continue;
      const x = out[last] = out[last] || { faculty: [] };
      if (code && col.name >= 0 && cells[col.name]) x.name = cells[col.name];
      const fac = col.fac >= 0 ? cells[col.fac] : '', sec = col.sec >= 0 ? cells[col.sec] : '';
      if (fac) x.faculty.push(sec ? `${sec}: ${fac}` : fac);
    }
    return out;
  }
  async function handleFiles(files) {
    if (!files.length || !canEdit()) return;
    const prog = $('#prog'), bar = prog && prog.firstElementChild, txt = $('#progText');
    const say = (t, p) => { if (txt) txt.textContent = t; if (prog) { prog.style.display = 'block'; bar.style.width = (p * 100).toFixed(0) + '%'; } };
    const merged = { students: [], issues: [], meta: {}, files: [] }, subjAdded = {};
    try {
      for (let fi = 0; fi < files.length; fi++) {
        const f = files[fi];
        const buf = await f.arrayBuffer();
        let res, pages = null;
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
          const out = await P.pdfTokens(window.pdfjsLib, new Uint8Array(buf), (p, n) => say(`Reading ${f.name}: page ${p} of ${n}`, (fi + p / n) / files.length));
          pages = out.pages;
          if (!out.tokens.length) throw new Error(`${f.name} has no readable text (it may be a scanned image). Please use the original PDF or an Excel export.`);
          res = P.parseBlocks(out.tokens);
        } else {
          say(`Reading ${f.name}…`, fi / files.length);
          const wb = XLSX.read(buf, { type: 'array' });
          res = { students: [], issues: [], meta: {}, layout: '' };
          const LAYOUT = { block: 'result-sheet layout', wide: 'one row per student', long: 'one row per subject entry', groups: 'one row per student, subject code in each group' };
          for (const sn of wb.SheetNames) {
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: true });
            const info = subjectInfo(rows);
            for (const c in info) { const m = master[c] || {}, x = info[c], add = {};
              if (x.name && !m.name) add.name = x.name;
              if (x.faculty.length && !m.faculty) add.faculty = x.faculty.join('; ');
              if (Object.keys(add).length) { master[c] = Object.assign(m, add); subjAdded[c] = master[c]; } }
            const r = P.parseRows(rows, sn);
            for (const k in r.meta || {}) if (r.meta[k] && !res.meta[k]) res.meta[k] = r.meta[k];   // summary sheets can still carry the institution / exam name
            if (!r.students.length) continue;
            res.issues.push(...r.issues);
            const joined = mergeStudents(res.students, r.students, res.issues, `Sheet "${sn}"`);
            const fresh = r.students.length - joined;
            res.layout = (res.layout ? res.layout + ', ' : '') + `sheet "${sn}": ${LAYOUT[r.layout] || r.layout}` +
              (joined ? (fresh ? ` (${joined} students already in an earlier sheet, joined)` : ` (same ${joined} students as an earlier sheet, joined, not counted again)`) : '');
          }
        }
        if (!res.students.length) throw new Error(`No student marks found in ${f.name}. Expected subject codes like 23MBA231 with CIA / SEE / Total.`);
        res.students.forEach(s => s.file = f.name);
        merged.issues.push(...res.issues);
        const joinedF = mergeStudents(merged.students, res.students, merged.issues, f.name);

        for (const k in res.meta) if (res.meta[k] && !merged.meta[k]) merged.meta[k] = res.meta[k];
        merged.files.push({ name: f.name, pages, layout: (res.layout === 'block' ? 'result-sheet layout' : res.layout) + (joinedF ? ` (${joinedF} students already in an earlier file, joined by USN)` : ''), students: res.students.length });
      }
      if (files.length > 1) { // renumber serials so merged files don't look like gaps
        merged.students.forEach((s, i) => { s.origSno = s.sno; s.sno = i + 1; });
      }
      const nAdd = Object.keys(subjAdded).length;
      if (nAdd) { await saveSubjects(subjAdded); merged.files[merged.files.length - 1].layout += `; also read subject names / faculty for ${nAdd} subjects from the summary sheets (saved in Subject names & rules)`; }
      say(`Done: ${merged.students.length} students`, 1);
      pending = merged; view = 'upload'; render();
    } catch (e) {
      console.error(e); say('', 0); alert('Could not read the file: ' + (e.message || e));
    }
  }

  // ---------- error report: Excel with the file's problems in red and the app's corrections in green ----------
  const FIELD_LABEL = { cia: 'CIA', see: 'SEE', total: 'Total', gp: 'Grade Point', cr: 'Credits', cp: 'Credit Points', sgpa: 'SGPA', grade: 'Grade', totalCP: 'Total credit points', usn: 'Register No', name: 'Name', code: 'Subject code' };
  const MARK_KEYS = ['cia', 'see', 'total', 'gp', 'cr', 'cp'];
  const fieldsOf = i => i.fields || (i.field ? [i.field] : []);
  const same = (a, b) => (a == null || a === '' || a === '-') && (b == null || b === '' || b === '-') ? true : (typeof a === 'number' || typeof b === 'number') ? Math.abs(+a - +b) < 0.005 : String(a) === String(b);
  function errorReport(ds, label) {
    const RA = A.analyze(Object.assign({}, ds, { totalPolicy: 'sheet' }), master, rules);   // the file exactly as it is
    const RC = A.analyze(Object.assign({}, ds, { totalPolicy: 'calc' }), master, rules);    // with the app's corrections
    const byUsn = (issues) => { const m = new Map(); for (const i of issues) { const k = i.usn || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(i); } return m; };
    const probA = byUsn(RA.issues), probC = byUsn(RC.issues.filter(i => i.type !== 'fix'));
    const corr = new Map(RC.students.map(s => [s.usn, s]));
    const badSet = list => new Set((list || []).flatMap(i => fieldsOf(i).map(f => (i.code || '') + '|' + f)));
    const G = Math.max(1, ...ds.students.map(s => s.order.length));
    const head = ['Sl.No', 'Register No', 'Name'];
    for (let g = 1; g <= G; g++) head.push('SUB' + g, 'CIA', 'SEE', 'TOTAL', 'Grade Point', 'Credits', 'Credit Points');
    const widths = [6, 17, 28].concat(Array(G).fill([11, 6, 6, 7, 7, 7, 8]).flat());
    const num = v => typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? +v : v;
    const raw = (d, k) => d[k] != null ? d[k] : (d[k + 'Flag'] || null);
    const title = (t, sub) => [[{ v: t, s: 'title' }], [{ v: sub, s: 'note' }], []];
    const when = new Date().toLocaleString('en-IN');

    // sheet 1: the file as it is, problems in red
    const s1 = title('1. The file as uploaded – problems marked in red', `Red cell = a value that does not match the rules or other values, or is missing. The reason is in the Remarks column. ${label} · ${when}`);
    s1.push(head.concat(['Total credit points', 'SGPA', 'GRADE', 'Problems', 'Remarks']).map(v => ({ v, s: 'head' })));
    let redCells = 0;
    for (const s of ds.students) {
      const iss = probA.get(s.usn) || [], bad = badSet(iss), R_ = (v, key) => { if (bad.has(key)) { redCells++; return { v, s: 'red' }; } return v; };
      const row = [s.sno, R_(s.usn, '|usn'), R_(s.name, '|name')];
      for (let g = 0; g < G; g++) {
        const code = s.order[g];
        if (!code) { row.push(null, null, null, null, null, null, null); continue; }
        const d = s.subjects[code] || {};
        row.push(R_(code, code + '|code'), ...MARK_KEYS.map(k => R_(raw(d, k), code + '|' + k)));
      }
      row.push(R_(s.totalCP, '|totalCP'), R_(num(s.sgpa), '|sgpa'), R_(s.grade, '|grade'),
        iss.length ? { v: iss.length, s: 'red' } : 0,
        iss.length ? { v: iss.map(i => (i.code ? i.code + ': ' : '') + i.msg).join('\n'), s: 'redwrap' } : 'OK');
      s1.push(row);
    }

    // sheet 2: after the app's corrections, changed cells in green
    const s2 = title('2. After the app’s corrections – changed values marked in green', `Green cell = value the app changed (the old value is in Remarks). Red cell = a problem the app could not correct. These values are used in the analysis only if "Apply corrections" was chosen at upload.`);
    s2.push(head.concat(['Total credit points', 'SGPA', 'GRADE', 'Changes', 'Remarks']).map(v => ({ v, s: 'head' })));
    let greenCells = 0, changedStudents = 0;
    for (const s of ds.students) {
      const c = corr.get(s.usn); if (!c) continue;
      const left = probC.get(s.usn) || [], bad = badSet(left), notes = [];
      const cell = (v, old, key, lab, code) => {
        if (bad.has(key)) return { v, s: 'red' };
        if (!same(v, old)) { greenCells++; notes.push(`${code ? code + ' ' : ''}${lab} ${old == null ? 'blank' : old} → ${v}`); return { v, s: 'green' }; }
        return v;
      };
      const row = [s.sno, s.usn, s.name];
      for (let g = 0; g < G; g++) {
        const code = s.order[g];
        if (!code) { row.push(null, null, null, null, null, null, null); continue; }
        const d = s.subjects[code] || {}, m = c.marks.find(x => x.code === code) || {};
        row.push(code, ...MARK_KEYS.map(k => cell(k === 'total' || k === 'gp' || k === 'cp' ? (m[k] != null ? m[k] : raw(d, k)) : raw(d, k), raw(d, k), code + '|' + k, FIELD_LABEL[k], code)));
      }
      const tcp = c.fixed ? r2(c.marks.reduce((a, m) => a + (m.cp || 0), 0)) : s.totalCP;
      const sg = c.fixed ? (c.pass ? c.sgpa : s.sgpa) : s.sgpa, gr = c.fixed ? (c.pass ? c.grade : s.grade) : s.grade;
      row.push(cell(tcp, s.totalCP, '|totalCP', 'Total credit points'), cell(num(sg), num(s.sgpa), '|sgpa', 'SGPA'), cell(gr, s.grade, '|grade', 'Grade'));
      if (notes.length) changedStudents++;
      const rem = notes.length ? 'Changed: ' + notes.join('; ') + (left.length ? '\nStill to check: ' + left.map(i => (i.code ? i.code + ': ' : '') + i.msg).join('; ') : '')
        : left.length ? 'Still to check: ' + left.map(i => (i.code ? i.code + ': ' : '') + i.msg).join('; ') : 'No change';
      row.push(notes.length ? { v: notes.length, s: 'green' } : 0, { v: rem, s: notes.length ? 'greenwrap' : left.length ? 'redwrap' : 'wrap' });
      s2.push(row);
    }

    // sheet 3: one row per problem
    const s3 = title('3. List of problems – one row per problem', 'Value in file = what the uploaded file says. After correction = what the app would use if "Apply corrections" is chosen (green when different).');
    s3.push(['#', 'Type', 'Problem', 'Register No', 'Name', 'Subject', 'Cell', 'Value in file', 'After correction', 'Remarks'].map(v => ({ v, s: 'head' })));
    const stByUsn = new Map(ds.students.map(s => [s.usn, s]));
    RA.issues.forEach((i, n) => {
      const s = stByUsn.get(i.usn), c = corr.get(i.usn), f = fieldsOf(i)[0];
      let inFile = null, after = null;
      if (s && f) {
        if (i.code && MARK_KEYS.includes(f)) { inFile = raw(s.subjects[i.code] || {}, f); const m = c && c.marks.find(x => x.code === i.code); after = m && m[f] != null ? m[f] : inFile; }
        else if (['sgpa', 'grade', 'totalCP', 'usn', 'name'].includes(f)) { inFile = s[f]; after = c && c.fixed ? (f === 'totalCP' ? r2(c.marks.reduce((a, m) => a + (m.cp || 0), 0)) : f === 'sgpa' ? c.sgpa : f === 'grade' ? c.grade : inFile) : inFile; }
      }
      s3.push([n + 1, { v: i.type === 'error' ? 'Problem' : 'Check', s: i.type === 'error' ? 'red' : 'yellow' }, issueTitle(i), i.usn || '', s ? s.name : '', i.code || '',
        fieldsOf(i).map(x => FIELD_LABEL[x] || x).join(', '), inFile == null ? { v: '(blank)', s: 'red' } : { v: inFile, s: 'red' },
        after == null || same(after, inFile) ? after : { v: after, s: 'green' }, { v: i.msg, s: 'wrap' }]);
    });
    if (!RA.issues.length) s3.push([{ v: 'No problems found – every value matches.', s: 'bold' }]);

    // summary
    const groups = issueGroups(RA);
    const sum = [[{ v: 'Data check report', s: 'title' }], [{ v: label, s: 'bold' }], [{ v: 'Created ' + when, s: 'note' }], [],
      [{ v: 'Students read', s: 'head' }, ds.students.length], [{ v: 'Subject entries read', s: 'head' }, RA.completeness.entries],
      [{ v: 'Problems found', s: 'head' }, RA.issues.length ? { v: RA.issues.length, s: 'red' } : 0],
      [{ v: 'Cells marked red (sheet 1)', s: 'head' }, redCells ? { v: redCells, s: 'red' } : 0],
      [{ v: 'Values the app can correct (sheet 2)', s: 'head' }, greenCells ? { v: greenCells, s: 'green' } : 0],
      [{ v: 'Students with corrections', s: 'head' }, changedStudents],
      [{ v: 'Used in the analysis', s: 'head' }, { v: ds.totalPolicy === 'calc' ? 'Corrected values (sheet 2) – "Apply corrections" was chosen' : 'The file as uploaded (sheet 1) – no corrections applied', s: 'bold' }], [],
      [{ v: 'Problem', s: 'head' }, { v: 'Count', s: 'head' }, { v: 'Students', s: 'head' }, { v: 'Subjects', s: 'head' }, { v: 'Why it happens', s: 'head' }, { v: 'What to do', s: 'head' }]];
    for (const g of groups) { const info = ISSUE_INFO[g.kind] || {};
      sum.push([{ v: info.title || 'Other note', s: g.type === 'error' ? 'red' : 'yellow' }, g.n, g.usns.size, [...g.codes].sort().join(', '), { v: info.why || g.sample.msg, s: 'wrap' }, { v: info[g.type] || '', s: 'wrap' }]); }
    if (!groups.length) sum.push([{ v: 'No problems – every value in the file matches the rules.', s: 'green' }]);
    sum.push([], [{ v: 'Colour key', s: 'bold' }], [{ v: 'Red', s: 'red' }, { v: 'Value in the file that does not match, or is missing (sheets 1 and 3)', s: 'plain' }],
      [{ v: 'Green', s: 'green' }, { v: 'Value changed by the app’s correction (sheets 2 and 3)', s: 'plain' }], [{ v: 'Yellow', s: 'yellow' }, { v: 'Worth checking, not necessarily wrong', s: 'plain' }]);
    const issueRows = RA.issues.filter(i => !i.usn).map(i => [{ v: issueTitle(i), s: 'red' }, { v: i.msg, s: 'wrap' }]);
    if (issueRows.length) sum.push([], [{ v: 'Problems not tied to one student', s: 'bold' }], ...issueRows);

    const tailW = [10, 8, 8, 9, 70];
    RAXlsx.download([
      { name: 'Summary', rows: sum, cols: [38, 12, 10, 30, 60, 60] },
      { name: '1 File with errors', rows: s1, cols: widths.concat(tailW), freeze: { rows: 4, cols: 3 }, filterRow: 3 },
      { name: '2 After correction', rows: s2, cols: widths.concat(tailW), freeze: { rows: 4, cols: 3 } },
      { name: '3 List of problems', rows: s3, cols: [6, 10, 34, 17, 26, 12, 18, 14, 16, 80], freeze: { rows: 4 } },
    ], 'Error report - ' + label.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\.[a-z]{3,4}$/i, '').slice(0, 80) + '.xlsx');
  }
  const r2 = v => Math.round(v * 100) / 100;

  // ---------- full export ----------
  function exportAll() {
    if (!R) return alert('Upload a result file first.');
    const sheets = RAWorkbook.sheets({ R, I, A, rules, subjName, faculty: facultyOf, groupBy: c => (master[c] || {}).groupBy });
    RAXlsx.download(sheets, fileStem() + '.xlsx');
    const gaps = R.issues.filter(i => i.kind === 'profile');
    if (gaps.length) toast(`Workbook downloaded. Some student details are missing (${gaps.map(i => ({ section: 'section', seat: 'seat type', gender: 'gender', ug: 'UG course' }[i.field])).join(', ')}) – they show as “Not given”. See the Data notes sheet.`, 'warn');
    else toast('Analysis workbook downloaded.');
  }

  // ---------- events ----------
  function redrawFac(c, focus) {
    const row = document.querySelector(`[data-frow="${c}"]`); if (!row) return;
    row.outerHTML = facRow(c, canEdit() ? '' : 'disabled');
    const el = document.querySelector(focus ? `[data-fac="${c}|${focus}"]` : `[data-frow="${c}"] [data-fac]`); if (el) el.focus();
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-print]')) { window.print(); return; }
    if (e.target.closest('[data-dlwb]')) { exportAll(); return; }
    if (e.target.closest('[data-pin]')) {
      const open = document.documentElement.dataset.nav !== 'open';
      document.documentElement.dataset.nav = open ? 'open' : ''; localStorage.setItem('ra.nav', open ? 'open' : ''); renderNav(); return;
    }
    const fm = e.target.closest('[data-facmode]');
    if (fm) { const [c, k] = fm.dataset.facmode.split('|'); (ui.facMode = ui.facMode || {})[c] = k; redrawFac(c); return; }
    const fa = e.target.closest('[data-facadd]');
    if (fa) {
      const c = fa.dataset.facadd, have = facSections(c).letters, next = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(l => !have.includes(l));
      if (next) { ui.facExtra = ui.facExtra || {}; ui.facExtra[c] = have.concat(next); redrawFac(c, next); }
      return;
    }
    const stu = e.target.closest('[data-stu]');
    if (stu) { const st = R && R.students.find(x => x.usn === stu.dataset.stu); if (st) openStudent(st); return; }
    const er = e.target.closest('[data-errrep]');
    if (er) { const ds = er.dataset.errrep === 'pending' ? pending : dataset; if (ds) { const cur = resultList.find(r => r.id === currentId);
      errorReport(ds, er.dataset.errrep === 'pending' ? (ds.files || []).map(f => f.name).join(', ') || 'Upload' : (cur ? cur.title : 'Result set')); } return; }
    const sg = e.target.closest('[data-seg]');
    if (sg) { const [v, k, val] = sg.dataset.seg.split('|'); U(v)[k] = val; render(); return; }
    const t = e.target.closest('[data-view],[data-go],[data-sort],[data-row],[data-export],[data-close],[data-close-sub],[data-act]');
    if (!t) { if (e.target.id === 'modal') $('#modal').classList.remove('on'); return; }
    if (t.dataset.view) { e.preventDefault(); go(t.dataset.view); }
    else if (t.dataset.go) {
      const [v, k, val] = t.dataset.go.split('|');
      if (k) { U(v); for (const key of Object.keys(ui[v])) if (key !== 'mode' && key !== 'n') ui[v][key] = ''; ui[v][k] = val; }
      go(v);
      if (v === 'subjects' && k === 'sel') setTimeout(() => { const d = $('#subDetail'); if (d) d.scrollIntoView({ behavior: 'smooth' }); }, 30);
    }
    else if (t.dataset.sort) {
      const [id, key] = t.dataset.sort.split('|'); const tb = tables[id];
      if (tb.sort === key) tb.dir = -tb.dir; else { tb.sort = key; tb.dir = tb.cols.find(c => c.key === key).num ? -1 : 1; }
      $('#tw-' + id).innerHTML = tableBody(id);
    }
    else if (t.dataset.row) { const [id, i] = t.dataset.row.split('|'); const tb = tables[id]; if (tb.opts.onRow) tb.opts.onRow(tb.view[+i]); }
    else if (t.dataset.export) exportTable(t.dataset.export);
    else if (t.hasAttribute('data-close')) $('#modal').classList.remove('on');
    else if (t.hasAttribute('data-close-sub')) { ui.subjects.sel = ''; render(); }
    else if (t.dataset.act) doAction(t.dataset.act);
  });
  let searchTimer = null;
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.f && t.type === 'search') {
      const [v, k] = t.dataset.f.split('|'); ui[v][k] = t.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { render(); const el = document.querySelector(`[data-f="${v}|${k}"]`); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 200);
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.f && t.tagName === 'SELECT') { const [v, k] = t.dataset.f.split('|'); ui[v][k] = t.value; render(); }
    else if (t.dataset.fac) {
      if (!canEdit()) return;
      const [c, l] = t.dataset.fac.split('|'); t.value = cleanName(t.value);
      const p = setFaculty(c, l, t.value); if (!p) return;
      t.closest('.fsec').classList.toggle('none', !t.value);
      $('#facList').innerHTML = facNames().map(n => `<option value="${esc(n)}">`).join('');
      $('#facCount').textContent = facCount([...new Set((R ? Object.keys(R.subjects) : []).concat(ui.masterOnly === false || !R ? Object.keys(master) : []))]);
      p.then(() => toast(`Saved ${c}${l ? ' · ' + l : ''}`));
    }
    else if (t.dataset.m) {
      if (!canEdit()) return;
      const [c, k] = t.dataset.m.split('|'); master[c] = master[c] || {};
      const val = k === 'ciaMax' || k === 'seeMax' ? (t.value ? +t.value : undefined) : t.value.trim();
      if (val === undefined || val === '') delete master[c][k]; else master[c][k] = val;
      saveSubjects({ [c]: master[c] }).then(() => toast('Saved ' + c)); reanalyze(); renderNav(); if (k === 'groupBy') redrawFac(c);
    }
    else if (t.dataset.rule) {
      if (!canEdit()) return;
      rules[t.dataset.rule] = +t.value;
      api('PUT', '/api/rules', rules).then(() => toast('Pass rules saved')).catch(showErr); reanalyze(); renderNav();
    }
    else if (t.dataset.ui) { const [v, k] = t.dataset.ui.split('|'); U(v)[k] = t.value === '' ? '' : Math.max(0, +t.value); render(); }
    else if (t.dataset.cmp) {
      const ids = [...document.querySelectorAll('[data-cmp]')].filter(x => x.checked).map(x => +x.dataset.cmp);
      U('compare').ids = ids.join(','); render();
    }
    else if (t.dataset.urole) { api('PATCH', '/api/users/' + t.dataset.urole, { role: t.value }).then(() => { toast('Role changed'); render(); }).catch(e => { showErr(e); render(); }); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#modal').classList.remove('on'); });
  const tip = $('#tip');
  document.addEventListener('mousemove', e => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) { tip.style.display = 'none'; return; }
    tip.textContent = t.dataset.tip; tip.style.display = 'block';
    const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8), y = e.clientY + 16;
    tip.style.left = x + 'px'; tip.style.top = (y + tip.offsetHeight > window.innerHeight ? e.clientY - tip.offsetHeight - 10 : y) + 'px';
  });
  $('#btnUpload').onclick = () => { go('upload'); $('#file').click(); };
  $('#file').onchange = e => { handleFiles([...e.target.files]); e.target.value = ''; };
  $('#btnExport').onclick = exportAll;
  $('#btnPrint').onclick = () => window.print();
  $('#btnUser').onclick = openAccount;
  function applyTheme(t) { document.documentElement.dataset.theme = t; $('#btnTheme').textContent = t === 'light' ? '☾ Dark' : '☀ Light'; $('#btnTheme').title = 'Switch to ' + (t === 'light' ? 'dark' : 'light') + ' theme'; }
  if (localStorage.getItem('ra.nav') === 'open') document.documentElement.dataset.nav = 'open';
  applyTheme(localStorage.getItem('ra.look') === 'dark' ? 'dark' : 'light');
  $('#btnTheme').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; localStorage.setItem('ra.look', t); applyTheme(t); };
  $('#resultPick').onchange = e => { if (e.target.value) openResult(+e.target.value).catch(showErr); };

  boot();
  window.RAApp = { handleFiles, get R() { return R; } };
})();
