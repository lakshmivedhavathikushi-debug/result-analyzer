/* Result analysis workbook: the exam office's sheets (Master Data, Failed Students, Subject Wise, Result Grade Wise,
 * Top 15, Faculty Wise, BIP) plus extra analysis, styled for RAXlsx.
 * RAWorkbook.sheets(ctx) -> [sheet]
 *   ctx: { R, I, A, rules, subjName(code), faculty(code) -> raw text, label } */
(function (root) {
  'use strict';
  const C = { navy: '1F3864', blue: '2F5597', blue2: '4472C4', sky: 'EAF0F8', zebra: 'F6F8FB', grey: '6B7280', ink: '1F2937',
    passF: 'E2F0D9', passT: '2E6B30', failF: 'FDE2E1', failT: 'B42318', warnF: 'FFF2CC', warnT: '7F6000', gold: 'FFE699', silver: 'E7E6E6', bronze: 'F8CBAD' };
  const GRADE = { O: ['0B6E4F', 'FFFFFF'], 'A+': ['C6E9D3', '14532D'], A: ['DDF0E3', '1F6B3A'], 'B+': ['E3EEFA', '1F4E79'], B: ['FFF4CE', '7F6000'],
    C: ['FCE4CC', '833C0B'], P: ['FAD9C8', '843C0C'], F: ['F8D0D0', 'B42318'] };
  const GRADE_RULE = { O: 'SGPA 9.00 and above', 'A+': '8.00 – 8.99', A: '7.00 – 7.99', 'B+': '6.00 – 6.99', B: '5.50 – 5.99', C: '5.00 – 5.49', P: '4.00 – 4.99', F: 'Failed in one or more subjects' };
  const CLASSES = ['Outstanding', 'First Class Exemplary', 'First Class Distinction', 'First Class', 'Higher Second Class', 'Second Class', 'Pass Class', 'Fail / Re-appear'];
  const PROF = { section: 'Section', seat: 'Seat type', gender: 'Gender', ug: 'UG / graduation course' };

  // ---- cell helpers ----
  const base = { border: 'thin', v: 'center' };
  const cell = (v, o, z) => ({ v, s: Object.assign({}, base, z ? { fill: C.zebra } : null, o) });
  const N = { h: 'center' }, D2 = { h: 'center', fmt: '0.00' }, D1 = { h: 'center', fmt: '0.0' }, PCT = { h: 'center', fmt: '0.0%' };
  const FAIL = { fill: C.failF, color: C.failT }, PASS = { fill: C.passF, color: C.passT, b: 1, h: 'center' }, WARN = { fill: C.warnF, color: C.warnT, i: 1 };
  const HEAD = { b: 1, color: 'FFFFFF', fill: C.blue, border: 'thin', h: 'center', v: 'center', wrap: 1 };
  const HEAD2 = Object.assign({}, HEAD, { fill: C.blue2 });
  const SECTION = { b: 1, color: C.navy, fill: C.sky, border: 'bottom', v: 'center', indent: 1 };
  const TOTAL = { b: 1, color: 'FFFFFF', fill: C.navy, border: 'thin', v: 'center' };
  const gradeCell = (g, z) => GRADE[g] ? cell(g, { fill: GRADE[g][0], color: GRADE[g][1], b: 1, h: 'center' }) : cell(g || '–', N, z);
  const resultCell = pass => cell(pass ? 'Pass' : 'Fail', pass ? PASS : Object.assign({ b: 1, h: 'center' }, FAIL));
  const medal = r => r === 1 ? C.gold : r === 2 ? C.silver : r === 3 ? C.bronze : null;
  const pct = (a, b) => (b ? a / b : 0);
  const round = (v, d) => (v == null || isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const colL = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

  /* Faculty are stored as text: one name for everybody ("Dr X") or a name per section ("A: Dr X; B: Dr Y", also "A, B: Dr X").
   * parseFaculty -> { all: 'Dr X', by: { A: 'Dr X' } }; facultyText turns it back into text. */
  function parseFaculty(raw) {
    const by = {}, plain = [];
    for (const p of String(raw || '').split(/[;\n|]+/).map(x => x.trim()).filter(Boolean)) {
      const m = p.match(/^(?:sec(?:tion)?s?\.?\s*)?([A-Z](?:\s*[,&+/]\s*[A-Z])*)\s*[:–-]\s*(.+)$/i);
      if (m) for (const k of m[1].toUpperCase().match(/[A-Z]/g)) by[k] = by[k] && by[k] !== m[2].trim() ? by[k] + ' & ' + m[2].trim() : m[2].trim(); else plain.push(p);
    }
    return { all: plain.join(' & '), by };
  }
  const facultyText = f => [f.all, ...Object.keys(f.by).sort().filter(k => f.by[k]).map(k => `${k}: ${f.by[k]}`)].filter(Boolean).join('; ');
  function facultyFor(raw, sec) {
    const f = parseFaculty(raw);
    if (sec && f.by[sec]) return f.by[sec];
    if (f.all) return f.all;
    if (sec) return '';
    const names = [...new Set(Object.values(f.by))];
    return names.length === 1 ? names[0] : facultyText(f);
  }

  /* Which students sit together for a subject:
   *   class = class section (A/B/C) · batch = specialisation batch of the subject's area (Finance A/B…) · all = one group
   * Auto: a subject that (almost) everyone takes uses the class section; an elective uses the batch when batches were uploaded. */
  const AREA_SHORT = { 'Finance': 'Finance', 'Marketing': 'Marketing', 'Human Resource': 'HR', 'AI & Business Analytics': 'Business Analytics', 'Operations & SCM': 'SCM' };
  function groupMode(R, code, setting) {
    if (setting === 'class' || setting === 'batch' || setting === 'all') return setting;
    const S = R.subjects[code]; if (!S) return 'class';
    return !S.common && S.entries.some(e => e.st.batches && e.st.batches[S.area]) ? 'batch' : 'class';
  }
  function groupOf(st, area, mode) {
    if (mode === 'all') return { key: 'all', label: 'All students', letter: '' };
    if (mode === 'batch') { const b = st.batches && st.batches[area], a = AREA_SHORT[area] || area;
      return b ? { key: 'b' + b, label: b === 'All' ? `${a} (one batch)` : `${a} ${b}`, letter: b === 'All' ? '' : b } : { key: 'zz', label: 'Not in a batch list', letter: '' }; }
    return st.section ? { key: 's' + st.section, label: 'Section ' + st.section, letter: st.section } : { key: 'zz', label: '', letter: '' };
  }

  // one subject split into its sections / batches: [{ key, label, letter, list }]
  function splitSubject(R, code, setting) {
    const S = R.subjects[code], mode = groupMode(R, code, setting), by = new Map();
    for (const x of S.entries) { const g = groupOf(x.st, S.area, mode); if (!by.has(g.key)) by.set(g.key, Object.assign({ list: [] }, g)); by.get(g.key).list.push(x); }
    return [...by.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  function sheets(ctx) {
    const { R, I, A, rules, subjName } = ctx, m = R.meta || {}, S = R.students;
    const facRaw = code => (ctx.faculty && ctx.faculty(code)) || '';
    const inst = m.institution || 'Result analysis';
    const exam = [m.program, m.semester ? 'Semester ' + m.semester : '', [m.examType, m.examYear].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    const made = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    const passRule = `Pass rule: CIA ≥ ${rules.ciaMinPct}% to sit SEE, SEE ≥ ${rules.seeMinPct}%`;
    const missing = Object.keys(PROF).map(k => [k, S.filter(s => !s[k]).length]).filter(x => x[1]);
    const gapLine = missing.length ? `⚠ Not in the uploaded file: ${missing.map(([k, n]) => `${PROF[k]} (${n === S.length ? 'all' : n} students)`).join(', ')}. Left blank – see the “Data Notes” sheet.` : '';
    const prof = (s, k, z) => cell(s[k] || null, k === 'section' || k === 'gender' ? N : null, z);   // missing = left blank (mentioned once at the top)
    const subj = code => R.subjects[code] || {};
    // optional columns, only when the data has them: major / minor specialisation and specialisation batches
    const batchText = s => s.batches ? Object.entries(s.batches).map(([a, b]) => b === 'All' ? (AREA_SHORT[a] || a) : `${AREA_SHORT[a] || a} ${b}`).sort().join(' · ') : '';
    const extraVal = (s, k) => k === 'batches' ? batchText(s) || null : s[k] || null;
    const EXTRA = [['specMajor', 'Major Specialisation', 18], ['specMinor', 'Minor Specialisation', 18], ['batches', 'Specialisation Batches', 26]].filter(([k]) => S.some(s => extraVal(s, k)));
    const ranked = S.filter(s => s.pass && s.sgpa != null).sort((a, b) => a.rank - b.rank);
    const out = [];

    // a report sheet: institution band, title band, info line, optional warning line, then the table
    function sheet(name, title, cols, o) {
      o = o || {};
      const W = cols.length, sh = { name, rows: [], merges: [], heights: {}, cf: [], cols, tab: o.tab || C.blue, grid: false, landscape: true, zoom: o.zoom || 100 };
      const band = (v, s, h) => { const r = sh.rows.length; sh.rows.push([{ v, s }].concat(Array(W - 1).fill({ v: null, s }))); sh.merges.push([r, 0, r, W - 1]); if (h) sh.heights[r] = h; };
      band(inst, { b: 1, sz: 16, color: 'FFFFFF', fill: C.navy, v: 'center', indent: 1 }, 30);
      band(title + (exam ? '   |   ' + exam : ''), { b: 1, sz: 12, color: C.navy, fill: C.sky, v: 'center', indent: 1 }, 22);
      band(`${o.info || passRule}   ·   Generated ${made}`, { i: 1, sz: 9, color: C.grey, v: 'center', indent: 1 }, 16);
      if (o.warn && gapLine) band(gapLine, { sz: 10, color: C.warnT, fill: C.warnF, v: 'center', indent: 1, wrap: 1 }, 30);
      else { sh.rows.push([]); sh.heights[sh.rows.length - 1] = 6; }
      sh.add = row => { sh.rows.push(row); return sh.rows.length - 1; };
      sh.head = (labels, style) => sh.add(labels.map((l, i) => ({ v: l, s: Array.isArray(style) ? style[i] : style || HEAD })));
      sh.section = (text) => { const r = sh.add([{ v: text, s: SECTION }].concat(Array(W - 1).fill({ v: null, s: SECTION }))); sh.merges.push([r, 0, r, W - 1]); sh.heights[r] = 20; return r; };
      sh.note = (text, s) => { const r = sh.add([{ v: text, s: Object.assign({ i: 1, sz: 10, color: C.grey, wrap: 1, v: 'top' }, s) }]); sh.merges.push([r, 0, r, W - 1]); sh.heights[r] = 30; return r; };
      sh.bar = (col, r1, r2, color) => { if (r2 >= r1) sh.cf.push({ ref: `${colL(col)}${r1 + 1}:${colL(col)}${r2 + 1}`, type: 'dataBar', color: color || '6FA8DC' }); };
      out.push(sh);
      return sh;
    }
    const clean = sh => { delete sh.add; delete sh.head; delete sh.section; delete sh.note; delete sh.bar; return sh; };

    const G = Math.max(1, ...S.map(s => s.marks.length));
    const status = mk => mk.status;
    const markVal = (mk, k) => mk[k] != null ? mk[k] : (k === 'see' && mk.flag ? (mk.flag === 'NE' ? 'MP' : mk.flag) : k === 'see' && mk.status === 'AB' ? 'AB' : null);

    // ---------- 1. Master Data ----------
    {
      const fixed = [['Sl.No', 6], ['Register No', 17], ['Name', 28], ['Section', 8], ['Seat Type', 17], ['Gender', 8], ['UG Equivalent Course', 30]].concat(EXTRA.map(([, l, w]) => [l, w]));
      const grp = [['Code', 11], ['CIA', 6], ['SEE', 6], ['Total', 7], ['Grade Point', 7], ['Credits', 7], ['Credit Points', 8]];
      const tail = [['Total CIA', 8], ['Total SEE', 8], ['Total Marks', 9], ['% Marks', 9], ['Total Credit Points', 10], ['SGPA', 8], ['Grade', 7], ['Result', 8], ['Failed Subjects', 9], ['Class', 24], ['Rank', 6]];
      const cols = fixed.map(x => x[1]).concat(...Array(G).fill(grp.map(x => x[1])), tail.map(x => x[1]));
      const sh = sheet('Master Data', 'Full master data – every student, every subject', cols, { warn: true, tab: C.navy, zoom: 90 });
      const h1 = sh.rows.length, F = fixed.length, T = F + G * 7;
      const top = [], sub = [];
      fixed.forEach(([l]) => { top.push({ v: l, s: HEAD }); sub.push({ v: null, s: HEAD }); });
      for (let g = 0; g < G; g++) { const hs = g % 2 ? HEAD2 : HEAD; grp.forEach(([l], i) => { top.push({ v: i ? null : `Subject ${g + 1}`, s: hs }); sub.push({ v: l, s: hs }); }); sh.merges.push([h1, F + g * 7, h1, F + g * 7 + 6]); }
      tail.forEach(([l]) => { top.push({ v: l, s: HEAD }); sub.push({ v: null, s: HEAD }); });
      sh.add(top); sh.add(sub); sh.heights[h1] = 20; sh.heights[h1 + 1] = 30;
      fixed.forEach((_, i) => sh.merges.push([h1, i, h1 + 1, i])); tail.forEach((_, i) => sh.merges.push([h1, T + i, h1 + 1, T + i]));
      const first = sh.rows.length;
      S.slice().sort((a, b) => (a.sno || 0) - (b.sno || 0)).forEach((s, idx) => {
        const z = idx % 2 === 1;
        const row = [cell(s.sno != null ? s.sno : idx + 1, N, z), cell(s.usn, null, z), cell(s.name, { b: 1 }, z), prof(s, 'section', z), prof(s, 'seat', z), prof(s, 'gender', z), prof(s, 'ug', z)].concat(EXTRA.map(([k]) => cell(extraVal(s, k), null, z)));
        for (let g = 0; g < G; g++) {
          const mk = s.marks[g];
          if (!mk) { for (let i = 0; i < 7; i++) row.push(cell(null, null, z)); continue; }
          const bad = !mk.pass, st = status(mk), F2 = o => Object.assign({}, N, bad ? FAIL : null, o);
          row.push(cell(mk.code, bad ? Object.assign({ b: 1 }, FAIL) : null, z),
            cell(markVal(mk, 'cia'), F2(st === 'NSAR' ? { b: 1 } : null), z), cell(markVal(mk, 'see'), F2(['SEE', 'AB', 'NE'].includes(st) ? { b: 1 } : null), z),
            cell(mk.total, F2({ b: 1 }), z), cell(mk.gp, F2({ fmt: '0.0' }), z), cell(mk.cr, N, z), cell(mk.cp, Object.assign({}, D1, bad ? FAIL : null), z));
        }
        const cia = s.marks.reduce((a, x) => a + (x.cia || 0), 0), see = s.marks.reduce((a, x) => a + (x.see || 0), 0), tcp = s.marks.reduce((a, x) => a + (x.cp || 0), 0);
        row.push(cell(cia, N, z), cell(see, N, z), cell(s.totalMarks, { h: 'center', b: 1 }, z), cell(s.pct != null ? s.pct / 100 : null, PCT, z), cell(round(tcp, 2), D1, z),
          cell(s.pass ? s.sgpa : '–', Object.assign({ b: 1 }, s.pass ? D2 : N), z), gradeCell(s.pass ? s.grade : 'F', z), resultCell(s.pass),
          cell(s.failCount || 0, s.failCount ? Object.assign({ b: 1 }, N, FAIL) : N, z), cell(s.classDesc, null, z),
          cell(s.rank || '–', Object.assign({}, N, medal(s.rank) ? { fill: medal(s.rank), b: 1 } : null), z));
        sh.add(row);
      });
      const last = sh.rows.length - 1;
      sh.bar(T + 3, first, last, '6FA8DC');
      sh.freeze = { rows: first, cols: 3 }; sh.filterRow = h1 + 1;
      clean(sh);
    }

    // ---------- 2. Failed Students ----------
    {
      const failed = S.filter(s => !s.pass).sort((a, b) => b.failCount - a.failCount || (a.sno || 0) - (b.sno || 0));
      const FG = Math.max(1, ...failed.map(s => s.marks.length));
      const cols = [6, 17, 26, 8, 16, 9, 50].concat(...Array(FG).fill([11, 6, 6]), [10, 7, 7, 9, 9]);
      const sh = sheet('Failed Students', `Failed students – ${failed.length} of ${S.length} (${(pct(failed.length, S.length) * 100).toFixed(1)}%)`, cols, { tab: 'C00000' });
      const head = ['Sl.No', 'Register No', 'Name', 'Section', 'Seat Type', 'No. of Subjects Failed', 'Failed In – and Why'];
      const hs = head.map(() => HEAD);
      for (let g = 0; g < FG; g++) { const s = g % 2 ? HEAD2 : HEAD; head.push(`SUB${g + 1}`, 'CIA', 'SEE'); hs.push(s, s, s); }
      head.push('Total Credit Points', 'SGPA', 'Grade', 'Total SEE', 'Total CIA'); hs.push(HEAD, HEAD, HEAD, HEAD, HEAD);
      const hr = sh.head(head, hs); sh.heights[hr] = 32;
      if (!failed.length) sh.add([cell('All students passed every subject.', PASS)]);
      failed.forEach((s, i) => {
        const z = i % 2 === 1;
        const why = s.marks.filter(x => !x.pass).map(x => {
          const X = subj(x.code), need = k => Math.ceil((k === 'cia' ? X.ciaMax : X.seeMax) * rules[k === 'cia' ? 'ciaMinPct' : 'seeMinPct'] / 100 - 1e-9);
          const d = x.status === 'SEE' ? `SEE ${x.see}/${X.seeMax}, needs ${need('see')}` : x.status === 'NSAR' ? `CIA ${x.cia}/${X.ciaMax}, needs ${need('cia')} – not eligible for SEE` : A.REASON[x.status];
          return `${x.code}${subjName(x.code) ? ' ' + subjName(x.code) : ''}: ${d}`;
        }).join('\n');
        const row = [cell(i + 1, N, z), cell(s.usn, null, z), cell(s.name, { b: 1 }, z), prof(s, 'section', z), prof(s, 'seat', z),
          cell(s.failCount, Object.assign({ b: 1 }, N, FAIL)), cell(why, { wrap: 1, sz: 10, color: C.failT, v: 'top' }, z)];
        for (let g = 0; g < FG; g++) {
          const mk = s.marks[g];
          if (!mk) { row.push(cell(null, null, z), cell(null, null, z), cell(null, null, z)); continue; }
          const bad = !mk.pass, F2 = Object.assign({}, N, bad ? Object.assign({ b: 1 }, FAIL) : null);
          row.push(cell(mk.code, bad ? Object.assign({ b: 1 }, FAIL) : null, z), cell(markVal(mk, 'cia'), mk.status === 'NSAR' ? F2 : N, z), cell(markVal(mk, 'see'), ['SEE', 'AB', 'NE'].includes(mk.status) ? F2 : N, z));
        }
        row.push(cell(round(s.marks.reduce((a, x) => a + (x.cp || 0), 0), 2), D1, z), cell('–', N, z), gradeCell('F'),
          cell(s.marks.reduce((a, x) => a + (x.see || 0), 0), N, z), cell(s.marks.reduce((a, x) => a + (x.cia || 0), 0), N, z));
        const r = sh.add(row); sh.heights[r] = Math.max(18, 14 * s.failCount + 4);
      });
      sh.freeze = { rows: hr + 1, cols: 3 }; sh.filterRow = hr;
      clean(sh);
    }

    // ---------- 3. Subject Wise ----------
    const subjRow = (code, entries) => {
      const by = k => entries.filter(e => e.m.status === k).length;
      const reg = entries.length, ab = by('AB'), ns = by('NSAR'), mp = by('NE'), nd = by('NODATA'), passed = entries.filter(e => e.m.pass).length;
      const tot = entries.map(e => e.m.total).filter(v => v != null), cia = entries.map(e => e.m.cia).filter(v => v != null), see = entries.map(e => e.m.see).filter(v => v != null);
      return { code, reg, appeared: reg - ab - ns - mp - nd, ab, ns, mp, passed, failed: reg - passed, avgCIA: avg(cia), avgSEE: avg(see), avgT: avg(tot), max: tot.length ? Math.max(...tot) : null };
    };
    // office order: core subjects everyone takes, then electives by code, then skill / immersion / open electives
    const tier = c => { const a = subj(c).area || ''; return /Immersion|Skill/.test(a) ? 2 : subj(c).entries.length >= S.length * rules.commonPct / 100 ? 0 : 1; };
    const codes = Object.keys(R.subjects).sort((a, b) => tier(a) - tier(b) || a.localeCompare(b));
    {
      const cols = [5, 11, 38, 26, 7, 10, 10, 8, 8, 7, 8, 8, 9, 8, 8, 8, 8, 8, 11];
      const sh = sheet('Subject Wise', `Subject-wise result – ${codes.length} subjects, ${S.length} students`, cols, { info: `NSSR = CIA below ${rules.ciaMinPct}% (not eligible for SEE) · MP = malpractice · Pass % is out of all registered students` });
      const hr = sh.head(['Sl.No', 'Subject Code', 'Subject', 'Faculty', 'Credits', 'Registered', 'Appeared SEE', 'Absent', 'NSSR', 'MP', 'Passed', 'Failed', 'Pass %', 'Fail %', 'Avg CIA', 'Avg SEE', 'Avg Total', 'Highest', 'Health']);
      sh.heights[hr] = 32;
      const first = sh.rows.length, passCells = [];
      const groups = {}; codes.forEach(c => { const b = c.replace(/[A-Z]$/, ''); if (b !== c) (groups[b] = groups[b] || []).push(c); });
      const done = new Set(); let n = 0, z = false;
      const put = (x, label, name, opts) => {
        const sty = opts && opts.sub ? { fill: C.sky, i: 1 } : null, Z = !sty && z;
        const health = !opts && I && I.subjects[x.code] ? I.subjects[x.code].health : '';
        const H = { Strong: PASS, Moderate: Object.assign({ b: 1, h: 'center' }, WARN, { i: 0 }), Low: Object.assign({ b: 1, h: 'center' }, FAIL) }[health];
        const fac = opts ? '' : (facultyFor(facRaw(x.code)) || null);
        const r = sh.add([cell(opts ? '' : ++n, Object.assign({}, N, sty), Z), cell(label, Object.assign({ b: 1 }, sty), Z), cell(name, Object.assign({ wrap: 1 }, sty), Z),
          cell(opts ? '' : fac, Object.assign({ wrap: 1 }, sty), Z),
          cell(opts ? '' : subj(x.code).credits || (subj(x.code).entries[0] && subj(x.code).entries[0].m.cr), Object.assign({}, N, sty), Z),
          cell(x.reg, Object.assign({}, N, sty), Z), cell(x.appeared, Object.assign({}, N, sty), Z), cell(x.ab, Object.assign({}, N, sty, x.ab ? FAIL : null), Z),
          cell(x.ns, Object.assign({}, N, sty, x.ns ? FAIL : null), Z), cell(x.mp, Object.assign({}, N, sty, x.mp ? FAIL : null), Z),
          cell(x.passed, Object.assign({ b: 1 }, N, sty), Z), cell(x.failed, Object.assign({ b: 1 }, N, sty, x.failed ? FAIL : null), Z),
          cell(pct(x.passed, x.reg), Object.assign({ b: 1 }, PCT, sty), Z), cell(pct(x.failed, x.reg), Object.assign({}, PCT, sty, x.failed ? { color: C.failT } : null), Z),
          cell(round(x.avgCIA, 1), Object.assign({}, D1, sty), Z), cell(round(x.avgSEE, 1), Object.assign({}, D1, sty), Z), cell(round(x.avgT, 1), Object.assign({ b: 1 }, D1, sty), Z),
          cell(x.max, Object.assign({}, N, sty), Z), health ? cell(health, H) : cell('', sty)]);
        if (!opts) { passCells.push(r); z = !z; }
        return r;
      };
      for (const code of codes) {
        if (done.has(code)) continue;
        const b = code.replace(/[A-Z]$/, ''), opts = groups[b] && groups[b].length > 1 ? groups[b].slice().sort() : [code];
        for (const c of opts) { done.add(c); put(subjRow(c, subj(c).entries), c, subjName(c) || '–'); }
        if (opts.length > 1) put(subjRow(b, opts.flatMap(c => subj(c).entries)), `${b} (all)`, `All ${opts.length} options: ${opts.map(c => c.slice(-1)).join(', ')}`, { sub: 1 });
      }
      const last = sh.rows.length - 1;
      sh.bar(12, first, last, '70AD47');
      const all = subjRow('', codes.flatMap(c => subj(c).entries));
      const T = (v, o) => cell(v, Object.assign({}, TOTAL, o));
      sh.add([T(''), T('All subjects'), T('All subject entries'), T(''), T(''), T(all.reg, N), T(all.appeared, N), T(all.ab, N), T(all.ns, N), T(all.mp, N), T(all.passed, N), T(all.failed, N),
        T(pct(all.passed, all.reg), PCT), T(pct(all.failed, all.reg), PCT), T(round(all.avgCIA, 1), D1), T(round(all.avgSEE, 1), D1), T(round(all.avgT, 1), D1), T(all.max, N), T('')]);
      const avgPass = avg(codes.map(c => pct(subj(c).passed, subj(c).entries.length)));
      sh.add([cell('', TOTAL), cell('Average', TOTAL), cell('Average of subject pass percentages', TOTAL)].concat(Array(9).fill(cell('', TOTAL)), [cell(avgPass, Object.assign({}, TOTAL, PCT))], Array(6).fill(cell('', TOTAL))));
      sh.freeze = { rows: hr + 1, cols: 3 };
      clean(sh);
    }

    // ---------- 4. Result Grade Wise ----------
    {
      const sh = sheet('Result Grade Wise', 'Result summary – overall, failures, grades and classes', [6, 46, 16, 16, 16], { tab: C.navy });
      const passed = S.filter(s => s.pass), sg = passed.map(s => s.sgpa).filter(v => v != null).sort((a, b) => a - b), n = S.length;
      // KPI tiles
      const tiles = [['Pass percentage', pct(passed.length, n), '0.0%'], ['Students', n, '0'], ['Average SGPA', avg(sg), '0.00'], ['Highest SGPA', sg.length ? sg[sg.length - 1] : null, '0.00']];
      const lab = sh.add([cell('', { border: 'none' })].concat(tiles.map(t => cell(t[0], { sz: 9, color: C.grey, fill: C.sky, h: 'center', border: 'none' }))));
      const val = sh.add([cell('', { border: 'none' })].concat(tiles.map(t => cell(t[1] == null ? '–' : t[1], { b: 1, sz: 20, color: C.navy, fill: C.sky, h: 'center', fmt: t[2], border: 'bottom' }))));
      sh.heights[lab] = 18; sh.heights[val] = 34; sh.add([]);
      sh.head(['Sl.No', 'Result', 'Number', '% of Students']);
      let k = 0;
      const line = (label, num, o) => { const z = k % 2 === 1; return sh.add([cell(++k, N, z), cell(label, o && o.label, z), cell(num, Object.assign({ b: 1 }, N, o && o.num), z), cell(o && o.noPct ? '' : pct(num, n), PCT, z)]); };
      sh.section('A.  Overall result');
      line('Total number of students', n);
      line('Students passed in all subjects', passed.length, { num: { color: C.passT } });
      line('Students failed in one or more subjects', n - passed.length, { num: n - passed.length ? { color: C.failT } : null });
      sh.section('B.  Students failed – by number of subjects');
      const maxF = Math.max(7, ...S.map(s => s.failCount || 0)); let r1 = sh.rows.length;
      for (let f = 1; f <= maxF; f++) { const c = S.filter(s => s.failCount === f).length; line(`Failed in ${f} subject${f > 1 ? 's' : ''}`, c, { num: c ? { color: C.failT } : null }); }
      sh.bar(3, r1, sh.rows.length - 1, 'E06666');
      sh.section('C.  Malpractice and absence');
      line('Students with a malpractice (M.P) case', S.filter(s => s.marks.some(x => x.status === 'NE')).length);
      line('Students absent for at least one SEE', S.filter(s => s.marks.some(x => x.status === 'AB')).length);
      line(`Not eligible for SEE in a subject (NSSR, CIA below ${rules.ciaMinPct}%)`, S.filter(s => s.marks.some(x => x.status === 'NSAR')).length);
      sh.section('D.  Grade-wise (SGPA)');
      r1 = sh.rows.length;
      for (const g of ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F']) {
        const c = g === 'F' ? n - passed.length : passed.filter(s => s.grade === g).length, z = k % 2 === 1;
        sh.add([cell(++k, N, z), cell(`Grade ${g}   ·   ${GRADE_RULE[g]}`, { fill: GRADE[g][0], color: GRADE[g][1], b: 1 }), cell(c, Object.assign({ b: 1 }, N), z), cell(pct(c, n), PCT, z)]);
      }
      sh.bar(3, r1, sh.rows.length - 1, '6FA8DC');
      sh.section('E.  Class-wise (% of marks)');
      r1 = sh.rows.length;
      for (const c of CLASSES) line(c, S.filter(s => s.classDesc === c).length);
      sh.bar(3, r1, sh.rows.length - 1, '6FA8DC');
      sh.section('F.  SGPA of students who passed all subjects');
      const sgLine = (l, v, f) => { const z = k % 2 === 1; sh.add([cell(++k, N, z), cell(l, null, z), cell(v, Object.assign({ b: 1 }, f || D2), z), cell('', null, z)]); };
      sgLine('Average SGPA', avg(sg)); sgLine('Median SGPA', sg.length ? (sg.length % 2 ? sg[(sg.length - 1) / 2] : (sg[sg.length / 2 - 1] + sg[sg.length / 2]) / 2) : null);
      sgLine('Highest SGPA', sg.length ? sg[sg.length - 1] : null); sgLine('Lowest SGPA', sg.length ? sg[0] : null);
      sgLine('Students with SGPA 8.00 and above', passed.filter(s => s.sgpa >= 8).length, N);
      clean(sh);
    }

    // ---------- 5. Top 15 ----------
    {
      const top = ranked.filter(s => s.rank <= 15);
      const MM = EXTRA.filter(([k]) => k !== 'batches');
      const sh = sheet('Top 15 Students', `Top 15 students by SGPA${top.length > 15 ? ' (ties included)' : ''}`, [7, 17, 28, 8, 18, 9, 32].concat(MM.map(x => x[2]), [8, 7, 9, 24]), { warn: true });
      const hr = sh.head(['Rank', 'Register No', 'Name', 'Section', 'Seat Type', 'Gender', 'Graduation'].concat(MM.map(x => x[1]), ['SGPA', 'Grade', '% Marks', 'Class']));
      top.forEach((s, i) => {
        const z = i % 2 === 1, md = medal(s.rank), M = md ? { fill: md } : null;
        sh.add([cell(s.rank, Object.assign({ b: 1, sz: md ? 12 : 11 }, N, M), z), cell(s.usn, M, z), cell(s.name, Object.assign({ b: 1 }, M), z), prof(s, 'section', z), prof(s, 'seat', z), prof(s, 'gender', z), prof(s, 'ug', z), ...MM.map(([k]) => cell(extraVal(s, k), null, z)),
          cell(s.sgpa, Object.assign({ b: 1 }, D2), z), gradeCell(s.grade, z), cell(s.pct / 100, PCT, z), cell(s.classDesc, null, z)]);
      });
      if (!top.length) sh.add([cell('No student has passed all subjects yet.', WARN)]);
      sh.freeze = { rows: hr + 1 };
      clean(sh);
    }

    // ---------- 6. Faculty Wise ----------
    {
      const sh = sheet('Faculty Wise', 'Faculty-wise result – each subject by section or specialisation batch', [5, 11, 36, 30, 18, 9, 7, 6, 6, 8, 8, 9, 9],
        { warn: true, info: `Core subjects use the class section, electives the specialisation batch. Faculty come from Subject names & rules, Faculty by section. NSSR = CIA below ${rules.ciaMinPct}%` });
      const hr = sh.head(['Sl.No', 'Subject Code', 'Subject Name', 'Faculty Name', 'Section / Batch', 'Students', 'NSSR', 'AB', 'MP', 'Failed', 'Passed', 'Pass %', 'Avg Total']);
      sh.heights[hr] = 30;
      const first = sh.rows.length;
      codes.forEach((code, i) => {
        const z = i % 2 === 1;
        const parts = splitSubject(R, code, ctx.groupBy && ctx.groupBy(code));
        const r0 = sh.rows.length;
        parts.forEach((g, j) => {
          const x = subjRow(code, g.list), fac = facultyFor(facRaw(code), g.letter);
          sh.add([cell(j ? null : i + 1, N, z), cell(j ? null : code, { b: 1 }, z), cell(j ? null : subjName(code) || '–', { wrap: 1 }, z),
            cell(fac || null, { wrap: 1 }, z), cell(g.label || null, Object.assign({ b: 1 }, N), z),
            cell(x.reg, N, z), cell(x.ns, Object.assign({}, N, x.ns ? FAIL : null), z), cell(x.ab, Object.assign({}, N, x.ab ? FAIL : null), z), cell(x.mp, Object.assign({}, N, x.mp ? FAIL : null), z),
            cell(x.failed, Object.assign({ b: 1 }, N, x.failed ? FAIL : null), z), cell(x.passed, Object.assign({ b: 1 }, N), z), cell(pct(x.passed, x.reg), Object.assign({ b: 1 }, PCT), z), cell(round(x.avgT, 1), D1, z)]);
        });
        if (parts.length > 1) for (const c of [0, 1, 2]) sh.merges.push([r0, c, sh.rows.length - 1, c]);
      });
      sh.bar(11, first, sh.rows.length - 1, '70AD47');
      sh.freeze = { rows: hr + 1, cols: 3 };
      clean(sh);
    }

    // ---------- 7. BIP top students ----------
    {
      const bip = codes.filter(c => /business\s*immersion|\bBIP\b/i.test(subjName(c)));
      const sh = sheet('BIP Top Students', 'Business Immersion Programme (BIP) – top students', [7, 17, 28, 8, 9, 9, 9, 9, 9]);
      if (!bip.length) sh.note('Left blank: no subject named “Business Immersion” was found because subject names are missing. Add them in Subject names & rules, or upload the office workbook with its “Subject Wise” sheet.');
      for (const code of bip) {
        const X = subj(code), e = X.entries.filter(x => x.m.total != null).sort((a, b) => b.m.total - a.m.total || (b.m.see || 0) - (a.m.see || 0));
        const tot = e.map(x => x.m.total);
        sh.section(`${code}  ${subjName(code)}   ·   ${e.length} students · average ${avg(tot) != null ? avg(tot).toFixed(1) : '–'} · highest ${tot.length ? tot[0] : '–'} / ${X.ciaMax + X.seeMax}`);
        sh.head(['Rank', 'Register No', 'Name', 'Section', `CIA /${X.ciaMax}`, `SEE /${X.seeMax}`, 'Total', 'Grade Point', '% Marks']);
        let rank = 0, prev = null;
        e.forEach((x, i) => { const k = x.m.total + '|' + x.m.see; if (k !== prev) rank = i + 1; prev = k; x.rank = rank; });
        e.filter(x => x.rank <= 10).forEach((x, i) => {
          const z = i % 2 === 1, md = medal(x.rank), M = md ? { fill: md } : null;
          sh.add([cell(x.rank, Object.assign({ b: 1 }, N, M), z), cell(x.st.usn, M, z), cell(x.st.name, Object.assign({ b: 1 }, M), z), prof(x.st, 'section', z),
            cell(x.m.cia, N, z), cell(x.m.see, N, z), cell(x.m.total, Object.assign({ b: 1 }, N), z), cell(x.m.gp, D1, z), cell(x.m.total / (X.ciaMax + X.seeMax), PCT, z)]);
        });
        sh.add([]);
      }
      clean(sh);
    }

    // ---------- 8. Group analysis ----------
    {
      const sh = sheet('Group Analysis', 'Results by section, seat type, gender and UG background', [40, 10, 10, 9, 10, 10, 10, 11, 10], { warn: true, tab: '7030A0' });
      const GP = Object.assign({}, PROF, S.some(s => s.specMajor) ? { specMajor: 'Major specialisation' } : null, S.some(s => s.specMinor) ? { specMinor: 'Minor specialisation' } : null);
      for (const k of Object.keys(GP)) {
        const PROF = GP;
        if (!S.some(s => s[k])) { sh.section(`By ${PROF[k].replace(/^[A-Z][a-z]/, x => x.toLowerCase())}`); sh.note(`${PROF[k]} is not in the uploaded file, so this part is left blank.`); sh.add([]); continue; }
        sh.section(`By ${PROF[k].replace(/^[A-Z][a-z]/, x => x.toLowerCase())}`);
        sh.head(['Group', 'Students', 'Passed All', 'Failed', 'Pass %', 'Avg SGPA', 'Highest SGPA', 'Grade A+ or O', 'Avg % Marks']);
        const by = {}; for (const s of S) (by[s[k] || '(blank)'] = by[s[k] || '(blank)'] || []).push(s);
        const r1 = sh.rows.length;
        Object.entries(by).sort((a, b) => (a[0] === '(blank)') - (b[0] === '(blank)') || (k === 'section' ? a[0].localeCompare(b[0]) : b[1].length - a[1].length)).forEach(([g, ss], i) => {
          const z = i % 2 === 1, p = ss.filter(s => s.pass), sgs = p.map(s => s.sgpa).filter(v => v != null);
          sh.add([cell(g, { b: 1 }, z), cell(ss.length, N, z), cell(p.length, N, z), cell(ss.length - p.length, Object.assign({}, N, ss.length - p.length ? FAIL : null), z),
            cell(pct(p.length, ss.length), Object.assign({ b: 1 }, PCT), z), cell(round(avg(sgs), 2), Object.assign({ b: 1 }, D2), z), cell(sgs.length ? Math.max(...sgs) : null, D2, z),
            cell(p.filter(s => s.grade === 'O' || s.grade === 'A+').length, N, z), cell(avg(ss.map(s => s.pct).filter(v => v != null)) / 100, PCT, z)]);
        });
        sh.bar(4, r1, sh.rows.length - 1, '70AD47'); sh.bar(5, r1, sh.rows.length - 1, '6FA8DC');
        sh.add([]);
      }
      clean(sh);
    }

    // ---------- 9. Subject toppers ----------
    {
      const sh = sheet('Subject Toppers', 'Top 3 students in every subject', [11, 36, 8, 17, 28, 8, 8, 8, 8], { tab: '7030A0' });
      const hr = sh.head(['Code', 'Subject', 'Position', 'Register No', 'Name', 'Section', 'CIA', 'SEE', 'Total']);
      codes.forEach((code, i) => {
        const z = i % 2 === 1, e = subj(code).entries.filter(x => x.m.pass && x.m.total != null).sort((a, b) => b.m.total - a.m.total || (b.m.see || 0) - (a.m.see || 0)).slice(0, 3);
        const r0 = sh.rows.length;
        e.forEach((x, j) => { const md = medal(j + 1);
          sh.add([cell(j ? null : code, { b: 1 }, z), cell(j ? null : subjName(code) || '–', { wrap: 1 }, z), cell(j + 1, Object.assign({ b: 1, fill: md }, N)), cell(x.st.usn, null, z), cell(x.st.name, { b: 1 }, z),
            prof(x.st, 'section', z), cell(x.m.cia, N, z), cell(x.m.see, N, z), cell(x.m.total, Object.assign({ b: 1 }, N), z)]); });
        if (e.length > 1) for (const c of [0, 1]) sh.merges.push([r0, c, sh.rows.length - 1, c]);
      });
      sh.freeze = { rows: hr + 1 };
      clean(sh);
    }

    // ---------- extra analysis (simple styled tables) ----------
    function table(name, title, head, widths, rows, o) {
      const sh = sheet(name, title, widths, Object.assign({ tab: '7F7F7F' }, o));
      const hr = sh.head(head); sh.heights[hr] = 30;
      if (!rows.length) sh.add([cell('None', { i: 1, color: C.grey })]);
      rows.forEach((r, i) => sh.add(r.map(v => v && typeof v === 'object' && 's' in v ? v : cell(v, typeof v === 'number' ? N : null, i % 2 === 1))));
      sh.freeze = { rows: hr + 1 }; if (rows.length) sh.filterRow = hr;
      return clean(sh);
    }
    if (I) {
      table('Subject Statistics', 'Subject statistics – spread, CIA vs SEE and health', ['Code', 'Subject', 'Health', 'Students', 'Pass %', 'Mean', 'Median', 'SD', 'Q1', 'Q3', 'Max', 'Min', 'CIA–SEE r', 'CIA–SEE gap (pts)', 'Flags'],
        [11, 34, 10, 9, 8, 8, 8, 7, 7, 7, 7, 7, 9, 10, 50],
        codes.map(c => { const X = I.subjects[c], t = X.stats, x = subj(c);
          return [c, subjName(c) || '–', cell(X.health, { Strong: PASS, Moderate: Object.assign({ b: 1, h: 'center' }, WARN, { i: 0 }), Low: Object.assign({ b: 1, h: 'center' }, FAIL) }[X.health]),
            x.appeared, cell(x.passPct / 100, PCT), round(t.mean, 1), t.median, round(t.sd, 1), t.q1, t.q3, t.max, t.min, X.r != null ? round(X.r, 2) : '–', x.gap, cell(X.flags.join('; '), { wrap: 1, sz: 10 })]; }));
      table('Borderline SEE', `Borderline SEE – within ${rules.borderline} marks of the pass mark`, ['Type', 'Register No', 'Name', 'Subject', 'CIA', 'SEE', 'Marks short / spare'], [20, 17, 28, 11, 7, 7, 12],
        I.borderline.justFailed.map(b => [cell('Missed pass mark', FAIL), b.st.usn, b.st.name, b.m.code, b.m.cia, b.m.see, b.short])
          .concat(I.borderline.justPassed.map(b => [cell('Scraped through', WARN), b.st.usn, b.st.name, b.m.code, b.m.cia, b.m.see, b.margin])));
      table('Early Warning', 'Early warning – weak CIA in several subjects', ['Register No', 'Name', 'Section', 'Weak CIA subjects', 'Subjects', 'Result'], [17, 28, 8, 10, 60, 9],
        I.atRisk.map(r => [r.st.usn, r.st.name, r.st.section || '–', r.weak.length, cell(r.weak.map(x => `${x.code} (${x.cia}/${x.ciaMax})`).join(', '), { wrap: 1 }), resultCell(r.st.pass)]));
    }
    const AT = A.attainment(R);
    table('Course Attainment', `Course outcome attainment – target ${rules.attTarget}% of marks`, ['Code', 'Subject', 'Faculty', 'Students', 'CIA % reaching target', 'CIA level', 'SEE % reaching target', 'SEE level', 'Direct attainment', 'Target met'],
      [11, 34, 26, 9, 11, 8, 11, 8, 10, 9],
      Object.values(AT).map(x => [x.code, subjName(x.code) || '–', facultyFor(facRaw(x.code)) || '–', x.n, x.ciaPct, x.ciaLv, x.seePct, x.seeLv, x.direct, x.met ? cell('Yes', PASS) : cell('No', Object.assign({ b: 1, h: 'center' }, FAIL))]));
    const P = A.reappear(R);
    table('Re-appear Plan', 'Supplementary / re-appear list by subject', ['Day', 'Code', 'Subject', 'Register No', 'Name', 'Reason', 'CIA', 'SEE'], [6, 11, 34, 17, 28, 30, 7, 7],
      P.subjects.flatMap(x => x.students.map(e => [x.day, x.code, subjName(x.code) || '–', e.st.usn, e.st.name, cell(A.REASON[e.m.status], FAIL), e.m.cia, e.m.see])));
    table('All Marks', 'All marks – one row per student and subject (for pivot tables)', ['Register No', 'Name', 'Section', 'Seat Type', 'Gender', 'Code', 'Subject', 'CIA', 'SEE', 'Total', 'Grade Point', 'Credits', 'Credit Points', 'Status'],
      [17, 28, 8, 17, 8, 11, 34, 7, 7, 7, 8, 8, 9, 22],
      S.flatMap(s => s.marks.map(x => [s.usn, s.name, s.section || '', s.seat || '', s.gender || '', x.code, subjName(x.code), x.cia, x.see, x.total, x.gp, x.cr, x.cp, x.pass ? cell('Pass', PASS) : cell(A.REASON[x.status], FAIL)])));

    // ---------- data notes ----------
    {
      const notes = [];
      for (const [k, n] of missing) notes.push(['Student details', `${PROF[k]} is missing for ${n === S.length ? 'all ' + n : n + ' of ' + S.length} students.`, 'Add a “' + { section: 'Section', seat: 'Seat Type', gender: 'Gender', ug: 'UG Equivalent Course Type' }[k] + '” column to the Excel (one row per student) and upload again.']);
      const noFac = codes.filter(c => !facRaw(c)), noName = codes.filter(c => !subjName(c));
      if (noFac.length) notes.push(['Faculty', `No faculty name for ${noFac.length} subject(s): ${noFac.join(', ')}.`, 'Add them in Subject names & rules → Faculty by section.']);
      const part = codes.flatMap(c => { const raw = facRaw(c); return raw ? splitSubject(R, c, ctx.groupBy && ctx.groupBy(c)).filter(g => g.letter && !facultyFor(raw, g.letter)).map(g => `${c} ${g.label}`) : []; });
      if (part.length) notes.push(['Faculty', `No faculty name for ${part.length} section(s): ${part.join(', ')}.`, 'Add them in Subject names & rules → Faculty by section.']);
      if (noName.length) notes.push(['Subject names', `No subject name for ${noName.length} code(s): ${noName.join(', ')}.`, 'Add them in Subject names & rules.']);
      const probs = R.issues.filter(i => i.kind !== 'profile');
      if (probs.length) notes.push(['Data check', `${probs.length} note(s) from the data check (${probs.filter(i => i.type === 'error').length} problem(s)).`, 'Open Data check in the app and download the error report for every cell in red / green.']);
      if (R.issues.some(i => i.type === 'fix')) notes.push(['Corrections', '“Apply corrections” was chosen at upload: wrong totals were replaced with CIA + SEE.', 'The error report shows each old and new value.']);
      const sh = sheet('Data Notes', 'Data notes – what is missing and how to fill it', [5, 18, 70, 60], { tab: notes.length ? 'BF8F00' : '70AD47', info: 'Missing details never stop the workbook: those cells and sections are simply left blank in the other sheets.' });
      sh.head(['#', 'Area', 'What is missing', 'How to fill it']);
      if (!notes.length) sh.add([cell('', PASS), cell('All good', PASS), cell('Every student detail, faculty and subject name is present.', PASS), cell('', PASS)]);
      notes.forEach((n, i) => { const r = sh.add([cell(i + 1, N), cell(n[0], { b: 1 }), cell(n[1], Object.assign({ wrap: 1 }, WARN, { i: 0 })), cell(n[2], { wrap: 1 })]); sh.heights[r] = 32; });
      clean(sh);
    }
    out[0].active = true;
    return out;
  }

  root.RAWorkbook = { sheets, facultyFor, parseFaculty, facultyText, splitSubject, groupMode, groupOf };
  if (typeof module !== 'undefined') module.exports = root.RAWorkbook;
})(typeof window !== 'undefined' ? window : globalThis);
