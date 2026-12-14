/* Result Analyzer - extraction engine.
 * Works in the browser and in Node (for testing).
 * Input to every parser: "tokens" = [{x, y, w, s, page}] where y grows downward.
 * PDF -> tokens via pdf.js item positions. Excel -> tokens via cell (col,row).
 */
(function (root) {
  const CODE_RE = /^\d{2}[A-Z]{2,5}\d{3}[A-Z]?$/;          // 23MBA231, 23MBA833B
  const NUM_RE = /^-?\d+(\.\d+)?$/;
  const USN_RE = /^(?=.*\d)(?=.*[A-Z])[A-Z0-9\/-]{7,20}$/;
  const ABSENT_RE = /^(AB|ABS|ABSENT|A|-|--|NA|N\/A|NE|MP|WH|X)$/i;
  const LABELS = [
    ['cp', /^CREDIT\s*POINTS?$/i],
    ['cr', /^CREDITS?(\s*ASSIGNED)?$/i],
    ['gp', /^GRADE\s*POINTS?$/i],
    ['total', /^TOTAL$/i],
    ['cia', /^(CIA|IA|INTERNALS?|INTERNAL\s*MARKS)$/i],
    ['see', /^(SEE|ESE|EXTERNALS?|EXTERNAL\s*MARKS|SEM\s*END)$/i],
  ];
  const STOP_WORDS = /^(SNO|SL\.?\s*NO\.?|SIN\/USN|USN|STUDENT\s*NAME|STUDENT|NAME|SUBJECT\s*CODE|SUBJECT|CODE|RESULT|SGPA|GRADE|TOTAL\s*CREDIT|POINTS|DIRECTOR|CONTROLLER\s*OF\s*EXAMINATIONS|PAGE.*)$/i;

  function labelOf(s) {
    const t = s.trim().replace(/\s+/g, ' ');
    for (const [k, re] of LABELS) if (re.test(t)) return k;
    return null;
  }

  // Group tokens into visual lines (per page, y tolerance)
  function toLines(tokens, tol) {
    const byPage = new Map();
    for (const t of tokens) {
      if (!t.s || !String(t.s).trim()) continue;
      if (!byPage.has(t.page)) byPage.set(t.page, []);
      byPage.get(t.page).push(t);
    }
    const lines = [];
    for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
      const ts = byPage.get(page).sort((a, b) => a.y - b.y || a.x - b.x);
      let cur = null;
      for (const t of ts) {
        if (cur && Math.abs(t.y - cur.y) <= tol) cur.toks.push(t);
        else { cur = { page, y: t.y, toks: [t] }; lines.push(cur); }
      }
      for (const l of lines) if (l.page === page) l.toks.sort((a, b) => a.x - b.x);
    }
    return lines;
  }

  function meta(lines) {
    const m = {};
    const text = lines.slice(0, 40).map(l => l.toks.map(t => t.s).join(' ')).join('\n');
    const g = (re) => { const r = text.match(re); return r ? r[1].trim() : ''; };
    m.institution = g(/^(.*INSTITUTE.*)$/im);
    m.program = g(/Program\s*:?\s*:\s*([A-Z .]+)/i) || g(/Program\s*:?\s*([A-Z .]+)/i);
    // semester: "Semester : 3", "Semester III" or "III SEMESTER"; only numbers / roman numerals count
    const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
    const sem = g(/Semester\s*:?\s*:?\s*(\d{1,2}|[IVX]{1,4})\b/i) || g(/\b(\d{1,2}|[IVX]{1,4})(?:st|nd|rd|th)?\s+Sem(?:ester)?\b/i);
    m.semester = ROMAN[sem.toUpperCase()] ? String(ROMAN[sem.toUpperCase()]) : sem;
    if (!m.program) m.program = g(/\b(MBA|BBA|MCA|BCA|B\.?\s?COM|M\.?\s?COM|PGDM)\b/i).toUpperCase();
    const MON = '(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*';
    m.examYear = g(/Examination\s*Year\s*:?\s*([A-Z0-9 \-]+)/i) || g(new RegExp('\\b(' + MON + '\\s*[-–]\\s*' + MON + '\\s*\\d{4})', 'i'));
    m.examType = g(/\(\s*([^)]*EXAM[^)]*)\)/i);
    return m;
  }

  /* ---------- Block layout (result-sheet style, PDF or Excel copy of it) ---------- */
  function parseBlocks(tokens, opts) {
    opts = opts || {};
    const tol = opts.lineTol != null ? opts.lineTol : 3;
    const lines = toLines(tokens, tol);
    const students = [];
    const issues = [];
    let cur = null, cols = null, spacing = 60, firstColX = 0, lastColX = 0;

    const close = () => { cur = null; };

    for (const line of lines) {
      const codes = line.toks.filter(t => CODE_RE.test(t.s.trim()));
      if (codes.length >= 2) {
        cols = codes.map(t => ({ code: t.s.trim(), x: t.x + (t.w || 0) / 2 })).sort((a, b) => a.x - b.x);
        const gaps = cols.slice(1).map((c, i) => c.x - cols[i].x);
        spacing = gaps.length ? Math.min(...gaps) : 60;
        firstColX = cols[0].x; lastColX = cols[cols.length - 1].x;
        cur = { sno: null, usn: null, nameParts: [], subjects: {}, order: cols.map(c => c.code),
                sgpa: null, grade: null, totalCP: null, page: line.page, extra: {} };
        for (const c of cols) cur.subjects[c.code] = {};
        students.push(cur);
        continue;
      }
      if (!cur) continue;

      const toks = line.toks;
      const leftLimit = firstColX - spacing / 2;
      const rightLimit = lastColX + spacing / 2;
      let lab = null, seenLabelX = null;
      for (const t of toks) {
        const l = labelOf(t.s);
        if (l && t.x < leftLimit) { lab = l; seenLabelX = t.x; }
      }
      // two-token labels split across items (e.g. "GRADE" "POINT")
      if (!lab) {
        for (let i = 0; i < toks.length - 1; i++) {
          const l = labelOf(toks[i].s + ' ' + toks[i + 1].s);
          if (l && toks[i].x < leftLimit) { lab = l; seenLabelX = toks[i].x; }
        }
      }

      // SGPA / GRADE / total credit points on the right side
      for (let i = 0; i < toks.length; i++) {
        const s = toks[i].s.trim();
        if (/^SGPA$/i.test(s) && toks[i + 1]) cur.sgpa = toks[i + 1].s.trim();
        else if (/^SGPA\s+\S+$/i.test(s)) cur.sgpa = s.split(/\s+/)[1];
        if (/^GRADE$/i.test(s) && toks[i + 1] && !/POINT/i.test(toks[i + 1].s)) cur.grade = toks[i + 1].s.trim();
        else if (/^GRADE\s+\S+$/i.test(s) && !/POINT/i.test(s)) cur.grade = s.split(/\s+/)[1];
      }
      const lineText = toks.map(t => t.s).join(' ');
      if (!lab && !/SGPA|GRADE/i.test(lineText)) {
        const right = toks.filter(t => t.x > rightLimit && NUM_RE.test(t.s.trim()));
        if (right.length === 1 && toks.every(t => t.x > rightLimit)) cur.totalCP = parseFloat(right[0].s);
      }

      // identity tokens on the left
      for (const t of toks) {
        const s = t.s.trim();
        if (t.x >= leftLimit) continue;
        if (labelOf(s) || STOP_WORDS.test(s)) continue;
        if (seenLabelX != null && t.x >= seenLabelX - 2) continue;
        if (!cur.usn && USN_RE.test(s) && /\d{3,}/.test(s)) { cur.usn = s; continue; }
        if (/^\d{1,4}$/.test(s) && cur.sno == null && !cur.usn) { cur.sno = parseInt(s, 10); continue; }
        const m = s.match(/^(\d{1,4})\s+([A-Z0-9]{7,20})$/);          // "1 P18FW23M015148"
        if (m && USN_RE.test(m[2])) { cur.sno = parseInt(m[1], 10); cur.usn = m[2]; continue; }
        if (/[A-Za-z]/.test(s) && !NUM_RE.test(s)) cur.nameParts.push({ y: line.y, x: t.x, s, page: line.page });
      }

      if (lab) {
        for (const t of toks) {
          const s = t.s.trim();
          if (t.x < leftLimit || t.x > rightLimit) continue;
          const x = t.x + (t.w || 0) / 2;
          let best = null, bd = 1e9;
          for (const c of cols) { const d = Math.abs(c.x - x); if (d < bd) { bd = d; best = c; } }
          if (!best || bd > spacing * 0.55) continue;
          const cell = cur.subjects[best.code];
          if (NUM_RE.test(s)) {
            if (cell[lab] != null) issues.push({ type: 'warn', kind: 'twovalues', field: lab, usn: cur.usn, code: best.code, msg: `Two values found for ${lab.toUpperCase()} (${cell[lab]} and ${s}) - kept the first` });
            else cell[lab] = parseFloat(s);
          } else if (ABSENT_RE.test(s)) {
            cell[lab + 'Flag'] = s.toUpperCase();
          }
        }
        if (lab === 'cp') close();   // credit points row is the last row of a block
      }
    }

    for (const st of students) {
      st.name = st.nameParts.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x).map(p => p.s).join(' ').replace(/\s+/g, ' ').trim();
      delete st.nameParts;
    }
    return { students, issues, meta: meta(lines), layout: 'block' };
  }

  /* ---------- Tabular layouts (Excel/CSV) ---------- */
  const H = {
    usn: /^(usn|sin\/usn|sin|reg(istration)?\.?\s*(no|number)?\.?|roll\s*(no|number)?\.?|register\s*no\.?|student\s*id|id)$/i,
    name: /^(student\s*name|name(\s*of\s*(the\s*)?student)?)$/i,
    sno: /^(s\.?\s*no\.?|sl\.?\s*no\.?|sno|serial(\s*no)?)$/i,
    code: /^(subject|course|paper)?\s*code$/i,
    cia: /^(cia|ia|internal(s)?|internal\s*marks|cie)$/i,
    see: /^(see|ese|external(s)?|external\s*marks|sem(ester)?\s*end(\s*exam)?)$/i,
    total: /^(total|total\s*marks|marks)$/i,
    gp: /^(grade\s*points?|gp)$/i,
    cr: /^(credits?(\s*assigned)?|cr)$/i,
    cp: /^(credit\s*points?|cp|gpw)$/i,
    sgpa: /^sgpa$/i,
    grade: /^(grade|result\s*grade|overall\s*grade)$/i,
    subname: /^(subject|course|paper)(\s*name|\s*title)?$/i,
  };
  const norm = v => (v == null ? '' : String(v).trim().replace(/\s+/g, ' '));
  // student details that are not marks (often only in the office's Excel, never in the result PDF)
  const PROFILE = {
    section: /^(sec|section|div|division|class\s*section)\.?$/i,
    seat: /^(seat\s*type|seat\s*category|quota|admission\s*(type|quota|category|through|mode)|admitted\s*through|mode\s*of\s*admission)$/i,
    gender: /^(gender|sex)$/i,
    major: /^major(\s*spec\w*)?$/i,
    minor: /^minor(\s*spec\w*)?$/i,
    ug: /^(ug|ug\s*(degree|course|programme|program)|.*equivalent\s*course.*|graduation(\s*(degree|course|type))?|qualifying\s*(degree|exam)|previous\s*(degree|qualification)|ug\s*background|degree)$/i,
  };
  const profileCols = head => { const m = {}; head.forEach((v, i) => { const t = norm(v); for (const k in PROFILE) if (m[k] == null && PROFILE[k].test(t)) m[k] = i; }); return m; };
  const readProfile = (st, row, pc) => { for (const k in pc) { const v = norm(row[pc[k]]); if (v && v !== '-') st[k] = k === 'section' ? v.toUpperCase() : v; } return st; };
  const numOrNull = v => { const s = norm(v); return NUM_RE.test(s) ? parseFloat(s) : null; };

  function setVal(cell, key, raw) {
    const s = norm(raw);
    if (s === '') return;
    if (NUM_RE.test(s)) cell[key] = parseFloat(s);
    else if (ABSENT_RE.test(s)) cell[key + 'Flag'] = s.toUpperCase();
  }

  // rows: array of arrays of cell values
  function parseLong(rows, hr, map) {
    const by = new Map(); const order = [], pc = profileCols(rows[hr]);
    for (let r = hr + 1; r < rows.length; r++) {
      const row = rows[r]; const usn = norm(row[map.usn]); const code = norm(row[map.code]).toUpperCase();
      if (!usn || !code) continue;
      if (!by.has(usn)) { by.set(usn, { usn, name: norm(row[map.name]), sno: numOrNull(row[map.sno]), subjects: {}, order: [], sgpa: null, grade: null }); order.push(usn); }
      const st = by.get(usn); readProfile(st, row, pc);
      if (!st.subjects[code]) { st.subjects[code] = {}; st.order.push(code); }
      const c = st.subjects[code];
      for (const k of ['cia', 'see', 'total', 'gp', 'cr', 'cp']) if (map[k] != null) setVal(c, k, row[map[k]]);
      if (map.subname != null && norm(row[map.subname])) c.subjectName = norm(row[map.subname]);
      if (map.sgpa != null && norm(row[map.sgpa])) st.sgpa = norm(row[map.sgpa]);
      if (map.grade != null && norm(row[map.grade])) st.grade = norm(row[map.grade]);
    }
    return { students: order.map(u => by.get(u)), issues: [], meta: {}, layout: 'long' };
  }

  function parseWide(rows, hr, sub, map) {
    // columns: code headers in row hr (merged -> carry to the right), sub-labels in row `sub` (or same cell "CODE CIA")
    const colInfo = [];
    let lastCode = null;
    const width = Math.max(...rows.slice(hr, hr + 3).map(r => r.length));
    for (let c = 0; c < width; c++) {
      const top = norm(rows[hr][c]).toUpperCase();
      const m = top.match(/(\d{2}[A-Z]{2,5}\d{3}[A-Z]?)/);
      if (m) lastCode = m[1];
      else if (top && !CODE_RE.test(top) && sub !== hr && labelOf(top) == null) lastCode = lastCode; // keep merge
      let lab = null;
      if (m) { const rest = top.replace(m[1], '').replace(/[_\-()]/g, ' ').trim(); lab = rest ? labelOf(rest) : null; }
      if (!lab && sub !== hr) lab = labelOf(norm(rows[sub][c]));
      if (lastCode && lab) colInfo.push({ c, code: lastCode, lab });
      if (!m && !lab && top && Object.values(map).includes(c)) lastCode = null;
    }
    const students = [], pc = profileCols(rows[hr]);
    for (let r = Math.max(hr, sub) + 1; r < rows.length; r++) {
      const row = rows[r]; const usn = norm(row[map.usn]);
      if (!usn || !/\d/.test(usn)) continue;
      const st = { usn, name: norm(row[map.name]), sno: numOrNull(row[map.sno]), subjects: {}, order: [],
                   sgpa: map.sgpa != null ? norm(row[map.sgpa]) || null : null, grade: map.grade != null ? norm(row[map.grade]) || null : null };
      readProfile(st, row, pc);
      for (const ci of colInfo) {
        if (!st.subjects[ci.code]) { st.subjects[ci.code] = {}; st.order.push(ci.code); }
        setVal(st.subjects[ci.code], ci.lab, row[ci.c]);
      }
      // drop subjects with no data at all (student did not take it)
      for (const code of [...st.order]) {
        const c = st.subjects[code];
        if (!Object.keys(c).length) { delete st.subjects[code]; st.order = st.order.filter(x => x !== code); }
      }
      students.push(st);
    }
    return { students, issues: [], meta: {}, layout: 'wide' };
  }

  /* ---------- Repeating subject groups in each row (Excel) ----------
   * Header:  Sl.No | Register No | NAME | SUB1 | CIA | SEE | TOTAL | Grade Point | Credits | Credit Points | SUB2 | CIA | ... | SGPA | GRADE
   * Rows:    1     | P18FW...    | NAME | 23MBA231 | 31 | 20 | 51 | 5.5 | 3 | 16.5 | 23MBA431 | ...
   * The subject code is a value in the row, so each student can have a different subject in each group. */
  const SUBCOL = /^(sub(ject)?\s*-?\s*\d+|sub(ject)?\s*code\s*\d*|course\s*code\s*\d*|paper\s*\d+|code\s*\d*)$/i;
  const PER_SUBJECT = ['cia', 'see', 'total', 'gp', 'cr', 'cp'];
  const TOTALCP = /^total\s*credit\s*points?$/i;
  function groupHeader(rows) {
    for (let hr = 0; hr < Math.min(rows.length, 25); hr++) {
      const row = rows[hr].map(norm);
      const ciaN = row.filter(v => H.cia.test(v)).length, subN = row.filter(v => SUBCOL.test(v)).length;
      if (ciaN < 2 && subN < 2) continue;
      // data rows below must carry the subject codes as values
      const data = rows.slice(hr + 1, hr + 8).filter(r => r.filter(v => CODE_RE.test(norm(v).toUpperCase())).length >= 2);
      if (data.length) return hr;
    }
    return -1;
  }
  function headKey(v) {
    if (TOTALCP.test(v)) return 'totalCP';
    for (const k of ['usn', 'name', 'sno', 'sgpa']) if (H[k].test(v)) return k;
    for (const k of PER_SUBJECT) if (H[k].test(v)) return k;
    if (H.grade.test(v)) return 'grade';
    return null;
  }
  function parseGroups(rows, hr) {
    const head = rows[hr].map(norm), keys = head.map(headKey), issues = [];
    const first = k => keys.indexOf(k), last = k => keys.lastIndexOf(k);
    let usnCol = first('usn');
    if (usnCol < 0) {   // no USN heading: use the column whose values look like USNs
      const width = Math.max(...rows.slice(hr + 1, hr + 20).map(r => r.length));
      let best = 0;
      for (let c = 0; c < width; c++) { const n = rows.slice(hr + 1, hr + 20).filter(r => USN_RE.test(norm(r[c]).toUpperCase()) && /\d{3,}/.test(norm(r[c]))).length; if (n > best) { best = n; usnCol = c; } }
    }
    const nameCol = first('name'), snoCol = first('sno'), sgpaCol = last('sgpa'), totalCPCol = last('totalCP'), pc = profileCols(rows[hr]);
    const students = [];
    for (let r = hr + 1; r < rows.length; r++) {
      const row = rows[r], usn = norm(row[usnCol]).toUpperCase();
      if (!usn || !/\d/.test(usn) || !USN_RE.test(usn)) continue;
      const codeCols = [];
      row.forEach((v, c) => { if (c !== usnCol && CODE_RE.test(norm(v).toUpperCase())) codeCols.push(c); });
      if (!codeCols.length) continue;
      const lastCode = codeCols[codeCols.length - 1];
      const st = readProfile({ usn, name: nameCol >= 0 ? norm(row[nameCol]) : '', sno: snoCol >= 0 ? numOrNull(row[snoCol]) : null, subjects: {}, order: [], sgpa: null, grade: null }, row, pc);
      codeCols.forEach((c, i) => {
        const code = norm(row[c]).toUpperCase(), end = i + 1 < codeCols.length ? codeCols[i + 1] : row.length;
        if (st.subjects[code]) { issues.push({ type: 'warn', kind: 'twice', field: 'code', usn, code, msg: 'Subject appears twice in the row - kept the first' }); return; }
        const cell = st.subjects[code] = {}; st.order.push(code);
        for (let j = c + 1; j < end; j++) {
          const k = keys[j];
          if (!PER_SUBJECT.includes(k)) { if (j > lastCode) break; continue; }   // after the last group: stop at the first non-subject column
          if (cell[k] != null || cell[k + 'Flag']) continue;
          setVal(cell, k, row[j]);
        }
      });
      // student totals sit after the last group
      const after = c => c > lastCode;
      if (sgpaCol >= 0 && after(sgpaCol)) { const v = norm(row[sgpaCol]); st.sgpa = NUM_RE.test(v) ? v : null; }
      const gradeCol = keys.map((k, i) => (k === 'grade' && after(i) ? i : -1)).filter(i => i >= 0).pop();
      if (gradeCol != null) { const v = norm(row[gradeCol]); st.grade = v && v !== '-' ? v : null; }
      if (totalCPCol >= 0 && after(totalCPCol)) st.totalCP = numOrNull(row[totalCPCol]);
      students.push(st);
    }
    return { students, issues, meta: {}, layout: 'groups' };
  }

  function parseRows(rows, sheetName) {
    rows = rows.map(r => (r || []).map(v => (v == null ? '' : v)));
    const gh = groupHeader(rows);
    if (gh >= 0) return parseGroups(rows, gh);
    // a header row with subject codes that repeats for every student = result-sheet (block) layout
    const codeRows = rows.filter(r => r.filter(v => CODE_RE.test(norm(v).toUpperCase())).length >= 2).length;
    if (codeRows > 1) return gridBlocks(rows);
    // find a header row
    for (let hr = 0; hr < Math.min(rows.length, 25); hr++) {
      const row = rows[hr].map(norm);
      const map = {};
      row.forEach((v, i) => { for (const k in H) if (map[k] == null && H[k].test(v)) { map[k] = i; break; } });
      if (map.usn == null) continue;
      const codeCount = row.filter(v => /\d{2}[A-Z]{2,5}\d{3}[A-Z]?/.test(v.toUpperCase())).length;
      if (map.code != null && (map.cia != null || map.see != null || map.total != null)) return parseLong(rows, hr, map);
      if (codeCount >= 1) {
        const next = (rows[hr + 1] || []).map(norm);
        const sub = next.filter(v => labelOf(v)).length >= 2 ? hr + 1 : hr;
        // identity columns may sit in the sub row instead
        if (sub !== hr) next.forEach((v, i) => { for (const k of ['sgpa', 'grade']) if (map[k] == null && H[k].test(v)) map[k] = i; });
        return parseWide(rows, hr, sub, map);
      }
    }
    return gridBlocks(rows);
  }
  // treat a grid as a copy of the result sheet (block layout); x = column, y = row
  function gridBlocks(rows) {
    const tokens = [];
    rows.forEach((row, r) => row.forEach((v, c) => {
      const s = norm(v); if (!s) return;
      tokens.push({ x: c * 100, w: 100, y: r, s: CODE_RE.test(s.toUpperCase()) ? s.toUpperCase() : s, page: 1 });
    }));
    const out = parseBlocks(tokens, { lineTol: 0 });
    out.layout = 'block';
    return out;
  }

  /* ---------- PDF -> tokens (pdf.js) ---------- */
  async function pdfTokens(pdfjs, data, onProgress) {
    const doc = await pdfjs.getDocument({ data, disableFontFace: true, isEvalSupported: false }).promise;
    const tokens = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const x = it.transform[4], y = vp.height - it.transform[5];
        // pdf.js sometimes merges several cells into one item - split on 2+ spaces or on single spaces between numbers/codes
        const parts = splitItem(it.str);
        if (parts.length === 1) tokens.push({ x, w: it.width, y, s: it.str.trim(), page: p });
        else {
          const per = it.width / it.str.length;
          let idx = 0;
          for (const part of parts) {
            const at = it.str.indexOf(part, idx); idx = at + part.length;
            tokens.push({ x: x + at * per, w: part.length * per, y, s: part, page: p });
          }
        }
      }
      if (onProgress) onProgress(p, doc.numPages);
    }
    return { tokens, pages: doc.numPages };
  }
  function splitItem(str) {
    const s = str.trim();
    const pieces = s.split(/\s+/);
    const allData = pieces.length > 1 && pieces.every(p => NUM_RE.test(p) || CODE_RE.test(p) || ABSENT_RE.test(p));
    if (allData) return pieces;
    if (/\s{2,}/.test(s)) return s.split(/\s{2,}/);
    return [s];
  }

  /* ---------- student details (section, seat type, gender, UG course) from any table ----------
   * rows: grid of cells. Every header row that has a Register No or Name column plus at least one detail column starts a table. */
  function detailRows(rows) {
    const out = []; let cols = null;
    rows = rows.map(r => (r || []).map(norm));
    for (const row of rows) {
      const usn = row.findIndex(v => H.usn.test(v)), name = row.findIndex(v => H.name.test(v) || /^name$/i.test(v)), pc = profileCols(row);
      if ((usn >= 0 || name >= 0) && Object.keys(pc).length) { cols = { usn, name, pc }; continue; }
      if (!cols) continue;
      const u = cols.usn >= 0 ? row[cols.usn].toUpperCase().replace(/\s+/g, '') : '', n = cols.name >= 0 ? row[cols.name] : '';
      if (!(u && /\d/.test(u)) && !(n && /[A-Za-z]{2}/.test(n))) continue;
      if (/^(total|grand total|sum)\b/i.test(n)) continue;
      const d = readProfile({ usn: u && /\d/.test(u) ? u : '', name: n }, row, cols.pc);
      if (Object.keys(PROFILE).some(k => d[k])) out.push(d);
    }
    return out;
  }
  // a PDF table: tokens -> lines -> cells under the header columns
  function detailTokens(tokens) {
    const lines = [];
    for (const t of tokens.slice().sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)) {
      const l = lines[lines.length - 1];
      if (l && l.page === t.page && Math.abs(l.y - t.y) <= 3) l.items.push(t); else lines.push({ page: t.page, y: t.y, items: [t] });
    }
    const grid = []; let anchors = null;
    for (const l of lines) {
      l.items.sort((a, b) => a.x - b.x);
      // heading words may come separately ("Register" "No"): join neighbours when together they name a column
      const known = v => H.usn.test(v) || H.name.test(v) || /^name$/i.test(v) || H.sno.test(v) || Object.values(PROFILE).some(re => re.test(v));
      const head = [];
      for (const t of l.items) { const p = head[head.length - 1], j = p && norm(p.s + ' ' + t.s);
        if (p && !known(norm(p.s)) && t.x - (p.x + (p.w || 0)) < 40 && (known(j) || !known(norm(t.s)))) head[head.length - 1] = { x: p.x, w: t.x + (t.w || 0) - p.x, s: j }; else head.push({ x: t.x, w: t.w, s: t.s }); }
      const texts = head.map(t => norm(t.s));
      const isHead = texts.some(v => H.usn.test(v) || H.name.test(v) || /^name$/i.test(v)) && texts.some(v => Object.values(PROFILE).some(re => re.test(v)));
      if (isHead) { anchors = head.map(t => t.x); grid.push(texts); continue; }
      if (!anchors) continue;
      const row = anchors.map(() => '');
      for (const t of l.items) { let c = 0; for (let i = 0; i < anchors.length; i++) if (t.x + 12 >= anchors[i]) c = i;   /* a cell may start a little left of its heading */ row[c] = (row[c] ? row[c] + ' ' : '') + norm(t.s); }
      grid.push(row);
    }
    return detailRows(grid);
  }

  // specialisation batch from a sheet name: "Fin ( A)" -> Finance A, "Mkg. (B)" -> Marketing B, "HR" / "All BA" -> one batch (all = list of the whole area)
  const BATCH_AREAS = [['Finance', /^(fin|finance|financial)$/], ['Marketing', /^(mkg|mktg|mkt|marketing)$/], ['Human Resource', /^(hr|hrm|human)$/],
    ['AI & Business Analytics', /^(ba|bam|analytics|ai)$/], ['Operations & SCM', /^(scm|ops|operations|supply|om)$/]];
  function sheetBatch(name) {
    const t = String(name || '').replace(/[().\-_,]/g, ' ').trim().split(/\s+/).filter(Boolean);
    let area = null;
    for (const w of t) for (const [a, re] of BATCH_AREAS) if (!area && re.test(w.toLowerCase())) area = a;
    if (!area) return null;
    const all = t.some(w => /^all$/i.test(w));
    const letter = !all && t.length > 1 && /^[A-Z]$/i.test(t[t.length - 1]) ? t[t.length - 1].toUpperCase() : '';
    return { area, letter, all };
  }

  root.RAParser = { parseBlocks, parseRows, pdfTokens, detailRows, detailTokens, sheetBatch, CODE_RE, PROFILE_KEYS: Object.keys(PROFILE) };
  if (typeof module !== 'undefined') module.exports = root.RAParser;
})(typeof window !== 'undefined' ? window : globalThis);
