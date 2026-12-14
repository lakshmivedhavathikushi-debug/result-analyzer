/* Result Analyzer - rules + analysis. Shared by browser and Node tests. */
(function (root) {
  const DEFAULT_RULES = { ciaMax: 50, seeMax: 50, ciaMinPct: 40, seeMinPct: 40, commonPct: 90, slowPct: 50, advPct: 75, borderline: 3,
    attTarget: 60, attL1: 50, attL2: 60, attL3: 70, attCiaW: 30, attGoal: 2 };
  const AREAS = { '1': 'Marketing', '2': 'Entrepreneurship / Core', '3': 'Finance', '4': 'Operations & SCM',
                  '5': 'AI & Business Analytics', '6': 'Human Resource', '7': 'Skill Enhancement', '8': 'Immersion / Electives' };
  const REASON = { PASS: 'Pass', SEE: 'Failed in SEE', NSAR: 'CIA below minimum (not eligible)', AB: 'Absent for SEE', NE: 'Malpractice (NE)', NODATA: 'No marks', SHEET: 'Marked fail on sheet' };

  function areaOf(code) { const m = code.match(/^\d{2}[A-Z]{2,5}(\d)/); return m ? (AREAS[m[1]] || 'Other') : 'Other'; }
  function gpFromTotal(total, max) { const pct = total / (max || 100) * 100; return Math.ceil(pct / 10 * 2 - 1e-9) / 2; }
  function sgpaGrade(v) {
    if (v == null || isNaN(v)) return '-';
    return v >= 9 ? 'O' : v >= 8 ? 'A+' : v >= 7 ? 'A' : v >= 6 ? 'B+' : v >= 5.5 ? 'B' : v >= 5 ? 'C' : v >= 4 ? 'P' : 'F';
  }
  function pctClass(p) {
    if (p == null) return '-';
    return p >= 90 ? 'Outstanding' : p >= 80 ? 'First Class Exemplary' : p >= 70 ? 'First Class Distinction' : p >= 60 ? 'First Class'
      : p >= 55 ? 'Higher Second Class' : p >= 50 ? 'Second Class' : p >= 40 ? 'Pass Class' : 'Fail';
  }
  function band(total, max) { const p = total / max * 100; return p >= 90 ? '90-100' : p >= 80 ? '80-89' : p >= 70 ? '70-79' : p >= 60 ? '60-69' : p >= 50 ? '50-59' : p >= 40 ? '40-49' : '<40'; }
  const BANDS = ['90-100', '80-89', '70-79', '60-69', '50-59', '40-49', '<40'];
  const r2 = v => Math.round(v * 100) / 100;

  function analyze(dataset, subjectMaster, rules) {
    rules = Object.assign({}, DEFAULT_RULES, rules || {});
    const fixTotals = dataset.totalPolicy === 'calc';   // only when someone chose "Apply corrections": otherwise nothing is changed
    subjectMaster = subjectMaster || {};
    const issues = (dataset.issues || []).slice();
    const students = [];
    const subjects = {};
    const subj = code => {
      if (!subjects[code]) {
        const m = subjectMaster[code] || {};
        subjects[code] = { code, name: m.name || '', area: m.area || areaOf(code), credits: null,
          ciaMax: m.ciaMax || rules.ciaMax, seeMax: m.seeMax || rules.seeMax, entries: [] };
      }
      return subjects[code];
    };

    // duplicates
    const seen = new Map();
    for (const s of dataset.students) {
      const key = s.usn || ('#' + s.sno);
      if (seen.has(key)) issues.push({ type: 'warn', kind: 'dup', field: 'usn', usn: s.usn, msg: `Student appears more than once (S.No ${seen.get(key)} and ${s.sno}). Both kept.` });
      else seen.set(key, s.sno);
    }

    for (const s of dataset.students) {
      const st = { sno: s.sno, usn: s.usn || '', name: s.name || '', marks: [], sheetSgpa: s.sgpa, sheetGrade: s.grade, totalCP: s.totalCP, file: s.file || '',
        section: s.section || '', seat: s.seat || '', gender: s.gender || '', ug: s.ug || '', specMajor: s.major || '', specMinor: s.minor || '', batches: s.batches || null };
      if (!s.usn) issues.push({ type: 'error', kind: 'usn', field: 'usn', usn: '', msg: `S.No ${s.sno}: USN not found` });
      if (!s.name) issues.push({ type: 'warn', kind: 'name', field: 'name', usn: s.usn, msg: `Name not found` });
      for (const code of s.order) {
        const d = s.subjects[code] || {};
        const S = subj(code);
        const ciaMax = S.ciaMax, seeMax = S.seeMax, max = ciaMax + seeMax;
        const m = { code, cia: d.cia, see: d.see, total: d.total, gp: d.gp, cr: d.cr, cp: d.cp, flag: d.seeFlag || d.ciaFlag || d.totalFlag || d.gpFlag || null };
        if (m.total == null && m.cia != null) m.total = m.cia + (m.see || 0);
        // Printed total that does not equal CIA + SEE: by default trust CIA + SEE and recalculate everything that depends on the total
        let fixed = null;
        if (m.cia != null && m.see != null && m.total != null && Math.abs(m.cia + m.see - m.total) > 0.01) {
          if (fixTotals) { fixed = { total: m.total, gp: m.gp, cp: m.cp }; m.total = r2(m.cia + m.see); st.fixed = (st.fixed || 0) + 1; }
          else issues.push({ type: 'error', kind: 'total', field: 'total', usn: st.usn, code, msg: `Total in the file is ${m.total}, but CIA ${m.cia} + SEE ${m.see} = ${r2(m.cia + m.see)}. Not changed - the file's total is used.` });
        }
        if (m.cr != null && S.credits == null) S.credits = m.cr;
        // status by the rules
        let status;
        if (m.flag === 'NE' || m.flag === 'MP') status = 'NE';
        else if (m.cia == null && m.see == null && m.total == null) status = 'NODATA';
        else if (m.cia != null && m.cia < ciaMax * rules.ciaMinPct / 100 - 1e-9) status = 'NSAR';
        else if (m.see == null) status = (m.cia == null ? 'NODATA' : 'AB');
        else if (m.see < seeMax * rules.seeMinPct / 100 - 1e-9) status = 'SEE';
        else status = 'PASS';
        // cross-checks against what the sheet printed
        if (m.cia != null && m.cia > ciaMax) issues.push({ type: 'warn', kind: 'max', field: 'cia', usn: st.usn, code, msg: `CIA ${m.cia} is above max ${ciaMax} - set the subject's max marks in Subjects` });
        if (m.see != null && m.see > seeMax) issues.push({ type: 'warn', kind: 'max', field: 'see', usn: st.usn, code, msg: `SEE ${m.see} is above max ${seeMax} - set the subject's max marks in Subjects` });
        if (fixed) {
          m.gp = status === 'PASS' ? gpFromTotal(m.total, max) : 0;
          if (m.cr != null) m.cp = r2(m.gp * m.cr);
          m.fixed = fixed;
          issues.push({ type: 'fix', kind: 'total', fields: ['total', 'gp', 'cp'], usn: st.usn, code, msg: `Total on sheet ${fixed.total}, but CIA ${m.cia} + SEE ${m.see} = ${m.total}. Used ${m.total}` +
            (fixed.gp != null && fixed.gp !== m.gp ? `; grade point ${fixed.gp} → ${m.gp}` : '') + (fixed.cp != null && fixed.cp !== m.cp ? `; credit points ${fixed.cp} → ${m.cp}` : '') + '.' });
        } else if (m.gp != null) {
          if (status === 'PASS' && m.gp === 0) { issues.push({ type: 'warn', kind: 'sheetfail', field: 'gp', usn: st.usn, code, msg: `Rules say pass, but sheet gives grade point 0 - counted as fail` }); status = 'SHEET'; }
          else if (status !== 'PASS' && m.gp > 0) issues.push({ type: 'warn', kind: 'sheetpass', field: 'gp', usn: st.usn, code, msg: `Rules say ${REASON[status]}, but sheet gives grade point ${m.gp}` });
          else if (status === 'PASS' && m.total != null && Math.abs(gpFromTotal(m.total, max) - m.gp) > 0.01)
            issues.push({ type: 'warn', kind: 'gp', field: 'gp', usn: st.usn, code, msg: `Grade point on sheet ${m.gp}, expected ${gpFromTotal(m.total, max)} from total ${m.total}` });
        }
        if (!fixed && m.gp != null && m.cr != null && m.cp != null && Math.abs(m.gp * m.cr - m.cp) > 0.01)
          issues.push({ type: 'warn', kind: 'cp', field: 'cp', usn: st.usn, code, msg: `Credit points ${m.cp} ≠ ${m.gp} × ${m.cr}` });
        if (status === 'SEE' && m.cia != null && m.see != null && m.cia >= ciaMax * rules.ciaMinPct / 100 && m.see == null) {}
        m.status = status; m.pass = status === 'PASS';
        m.gpCalc = m.pass && m.total != null ? gpFromTotal(m.total, max) : 0;
        m.max = max; m.ciaMax = ciaMax; m.seeMax = seeMax;
        st.marks.push(m);
        S.entries.push({ st, m });
      }
      st.failed = st.marks.filter(m => !m.pass);
      st.failCount = st.failed.length;
      st.pass = st.failCount === 0;
      const credits = st.marks.reduce((a, m) => a + (m.cr || 0), 0);
      const cp = st.marks.reduce((a, m) => a + (m.cr || 0) * (m.gp != null ? m.gp : m.gpCalc), 0);
      st.credits = credits;
      st.sgpaCalc = credits ? r2(cp / credits) : null;
      const sheetS = parseFloat(st.sheetSgpa);
      if (st.fixed) {   // the sheet's SGPA, grade and total credit points were worked out from the wrong total(s): recalculate
        const oldG = st.sheetGrade;
        st.sgpa = st.pass ? st.sgpaCalc : null;
        st.grade = st.pass ? sgpaGrade(st.sgpa) : 'F';
        if (st.pass && (!isNaN(sheetS) || oldG)) issues.push({ type: 'fix', kind: 'sgpafix', fields: ['sgpa', 'grade', 'totalCP'], usn: st.usn,
          msg: `${st.fixed} total(s) corrected, so SGPA and grade were recalculated: SGPA ${isNaN(sheetS) ? '–' : sheetS} → ${st.sgpa}` + (oldG && oldG !== '-' && oldG !== st.grade ? `, grade ${oldG} → ${st.grade}` : '') + '.' });
      } else {
        st.sgpa = st.pass ? (!isNaN(sheetS) ? sheetS : st.sgpaCalc) : null;
        st.grade = st.pass ? (st.sheetGrade && st.sheetGrade !== '-' ? st.sheetGrade : sgpaGrade(st.sgpa)) : 'F';
      }
      const totObt = st.marks.reduce((a, m) => a + (m.total || 0), 0), totMax = st.marks.reduce((a, m) => a + m.max, 0);
      st.totalMarks = totObt; st.maxMarks = totMax; st.pct = totMax ? r2(totObt / totMax * 100) : null;
      st.classDesc = st.pass ? pctClass(st.pct) : 'Fail / Re-appear';
      if (!st.fixed && st.pass && !isNaN(sheetS) && st.sgpaCalc != null && Math.abs(Math.floor(st.sgpaCalc * 100) / 100 - sheetS) > 0.011 && Math.abs(st.sgpaCalc - sheetS) > 0.011)
        issues.push({ type: 'warn', kind: 'sgpa', field: 'sgpa', usn: st.usn, msg: `SGPA on sheet ${sheetS}, recalculated ${st.sgpaCalc}` });
      if (!st.fixed && st.pass && st.sheetGrade && st.sheetGrade !== '-' && sgpaGrade(st.sgpa) !== st.sheetGrade)
        issues.push({ type: 'warn', kind: 'grade', field: 'grade', usn: st.usn, msg: `Grade on sheet ${st.sheetGrade}, SGPA ${st.sgpa} gives ${sgpaGrade(st.sgpa)}` });
      if (!st.pass && !isNaN(sheetS)) issues.push({ type: 'warn', kind: 'sgpafail', field: 'sgpa', usn: st.usn, msg: `Has ${st.failCount} failed subject(s) but sheet shows SGPA ${sheetS}` });
      if (st.totalCP != null && !st.fixed) {
        const sumCP = st.marks.reduce((a, m) => a + (m.cp || 0), 0);
        if (Math.abs(sumCP - st.totalCP) > 0.01) issues.push({ type: 'warn', kind: 'totalcp', field: 'totalCP', usn: st.usn, msg: `Total credit points on sheet ${st.totalCP}, sum of subjects ${sumCP}` });
      }
      students.push(st);
    }

    // elective group: subjects not taken by (almost) everyone
    const N = students.length;
    const common = new Set(Object.values(subjects).filter(S => S.entries.length >= N * rules.commonPct / 100).map(S => S.code));
    for (const st of students) {
      const cnt = {};
      for (const m of st.marks) if (!common.has(m.code)) { const a = subjects[m.code].area; if (/Immersion|Skill/.test(a)) continue; cnt[a] = (cnt[a] || 0) + 1; }
      const parts = Object.entries(cnt).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      st.group = parts.length ? parts.map(([a, n]) => a.replace(' / Core', '')).join(' + ') : 'Common only';
      st.major = parts.length ? parts[0][0].replace(' / Core', '') : '-';
    }

    // subject stats
    for (const S of Object.values(subjects)) {
      const e = S.entries, n = e.length;
      const vals = k => e.map(x => x.m[k]).filter(v => v != null);
      const avg = a => a.length ? r2(a.reduce((x, y) => x + y, 0) / a.length) : null;
      const totals = vals('total');
      S.common = common.has(S.code);
      S.appeared = n;
      S.passed = e.filter(x => x.m.pass).length;
      S.failed = n - S.passed;
      S.byStatus = {}; for (const x of e) S.byStatus[x.m.status] = (S.byStatus[x.m.status] || 0) + 1;
      S.passPct = n ? r2(S.passed / n * 100) : 0;
      S.avgCIA = avg(vals('cia')); S.avgSEE = avg(vals('see')); S.avgTotal = avg(totals);
      S.max = totals.length ? Math.max(...totals) : null; S.min = totals.length ? Math.min(...totals) : null;
      S.ciaPct = S.avgCIA != null ? r2(S.avgCIA / S.ciaMax * 100) : null;
      S.seePct = S.avgSEE != null ? r2(S.avgSEE / S.seeMax * 100) : null;
      S.gap = S.ciaPct != null && S.seePct != null ? r2(S.ciaPct - S.seePct) : null;
      S.bands = Object.fromEntries(BANDS.map(b => [b, 0]));
      for (const x of e) if (x.m.total != null) S.bands[band(x.m.total, x.m.max)]++;
      const sd = totals.length ? Math.sqrt(totals.reduce((a, v) => a + (v - S.avgTotal) ** 2, 0) / totals.length) : null;
      S.sd = sd != null ? r2(sd) : null;
    }

    // ranks (all-pass students by SGPA, then % marks)
    const ranked = students.filter(s => s.pass && s.sgpa != null).sort((a, b) => b.sgpa - a.sgpa || b.pct - a.pct);
    let rank = 0, prev = null;
    ranked.forEach((s, i) => { const key = s.sgpa + '|' + s.pct; if (key !== prev) rank = i + 1; prev = key; s.rank = rank; });

    // completeness summary
    const snos = students.map(s => s.sno).filter(v => v != null);
    const maxSno = snos.length ? Math.max(...snos) : 0;
    const gaps = []; const set = new Set(snos);
    for (let i = 1; i <= maxSno; i++) if (!set.has(i)) gaps.push(i);
    const entries = students.reduce((a, s) => a + s.marks.length, 0);
    const missing = [];
    for (const s of students) for (const m of s.marks) {
      const lacks = ['cia', 'total'].filter(k => m[k] == null);
      if (lacks.length) missing.push({ usn: s.usn, code: m.code, fields: lacks, msg: `No ${lacks.join(', ').toUpperCase()} found for this subject` });
    }
    if (gaps.length) issues.unshift({ type: 'error', kind: 'gaps', msg: `Serial numbers missing from the file: ${gaps.join(', ')}` });
    // student details used by the analysis workbook (section, seat type, gender, UG course): report what is missing, never stop
    const PROF = { section: 'Section', seat: 'Seat type', gender: 'Gender', ug: 'UG / graduation course' };
    for (const k in PROF) {
      const miss = students.filter(s => !s[k]);
      if (!miss.length || !students.length) continue;
      issues.push({ type: 'warn', kind: 'profile', field: k, msg: miss.length === students.length
        ? `${PROF[k]} is not in the uploaded file for any student. Those cells are left blank in the analysis workbook.`
        : `${PROF[k]} is missing for ${miss.length} of ${students.length} students: ${miss.slice(0, 12).map(s => s.usn).join(', ')}${miss.length > 12 ? ` and ${miss.length - 12} more` : ''}.` });
    }
    for (const x of missing) issues.push(Object.assign({ type: 'error', kind: 'missing' }, x));

    return { students, subjects, issues, rules, meta: dataset.meta || {}, files: dataset.files || [],
      completeness: { students: N, entries, maxSno, gaps, missing: missing.length, pages: dataset.pages || null } };
  }


  /* ---------- institutional insights ---------- */
  function stats(arr) {
    const a = arr.filter(v => v != null && !isNaN(v)).slice().sort((x, y) => x - y), n = a.length;
    if (!n) return { n: 0 };
    const mean = a.reduce((x, y) => x + y, 0) / n;
    const q = p => { const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
    const sd = Math.sqrt(a.reduce((x, v) => x + (v - mean) ** 2, 0) / n);
    const skew = sd ? a.reduce((x, v) => x + ((v - mean) / sd) ** 3, 0) / n : 0;
    return { n, mean: r2(mean), median: r2(q(0.5)), q1: r2(q(0.25)), q3: r2(q(0.75)), sd: r2(sd), skew: r2(skew), min: a[0], max: a[n - 1] };
  }
  function pearson(xs, ys) {
    const n = xs.length; if (n < 3) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    return sxx && syy ? r2(sxy / Math.sqrt(sxx * syy)) : null;
  }

  function insights(R) {
    const rules = R.rules;
    const out = { subjects: {}, learners: { advanced: [], average: [], slow: [] }, borderline: { justFailed: [], justPassed: [] }, atRisk: [] };
    // subject research metrics
    for (const S of Object.values(R.subjects)) {
      const tot = S.entries.map(e => e.m.total), st = stats(tot);
      const pairs = S.entries.filter(e => e.m.cia != null && e.m.see != null);
      const r = pearson(pairs.map(e => e.m.cia / S.ciaMax), pairs.map(e => e.m.see / S.seeMax));
      const gps = S.entries.map(e => e.m.pass ? (e.m.gp != null ? e.m.gp : e.m.gpCalc) : 0);
      const pi = gps.length ? r2(gps.reduce((a, b) => a + b, 0) / gps.length * 10) : null;   // Performance Index: mean grade point as % of 10
      const passed = S.entries.filter(e => e.m.pass).map(e => e.m.total);
      const top = S.entries.filter(e => e.m.total != null).sort((a, b) => b.m.total - a.m.total)[0];
      const flags = [];
      if (S.passPct < 95) flags.push(`Fail rate ${(100 - S.passPct).toFixed(1)}%`);
      if (st.mean != null && st.mean < 62) flags.push(`Low average (${st.mean} / 100)`);
      if (st.sd > 15) flags.push(`High spread (SD ${st.sd})`);
      if (st.skew > 0.8) flags.push('Most students score low (right-skewed)');
      if (S.gap != null && S.gap > 15) flags.push(`CIA ${S.gap} pts above SEE`);
      if (r != null && r < 0.3 && pairs.length >= 10 && st.mean < 80) flags.push(`CIA predicts SEE poorly (r = ${r})`);
      const health = S.passPct >= 98 && st.mean >= 70 ? 'Strong' : (S.passPct < 95 || st.mean < 62 || flags.length >= 3) ? 'Low' : 'Moderate';
      out.subjects[S.code] = Object.assign({ code: S.code, r, pi, flags, health, topper: top ? { st: top.st, total: top.m.total } : null,
        passedMean: passed.length ? r2(passed.reduce((a, b) => a + b, 0) / passed.length) : null }, { stats: st });
    }
    // learners (NAAC 2.2.1): by % of total marks; any failure = slow learner
    for (const s of R.students) {
      const cat = !s.pass || s.pct < rules.slowPct ? 'slow' : s.pct >= rules.advPct ? 'advanced' : 'average';
      s.learner = cat; out.learners[cat].push(s);
      // early warning: weak internals across several subjects
      const weak = s.marks.filter(m => m.cia != null && m.cia / m.ciaMax < 0.5);
      if (weak.length >= 3 || (weak.length >= 2 && !s.pass)) out.atRisk.push({ st: s, weak });
    }
    // borderline SEE marks (moderation / revaluation planning)
    for (const s of R.students) for (const m of s.marks) {
      if (m.see == null || m.status === 'NSAR') continue;
      const passMark = m.seeMax * rules.seeMinPct / 100, d = m.see - passMark;
      if (d < 0 && d >= -rules.borderline) out.borderline.justFailed.push({ st: s, m, short: r2(-d) });
      else if (d >= 0 && d < rules.borderline) out.borderline.justPassed.push({ st: s, m, margin: r2(d) });
    }
    // class/division summary
    const cls = {}; for (const s of R.students) cls[s.classDesc] = (cls[s.classDesc] || 0) + 1;
    out.classes = cls;
    const sg = R.students.filter(s => s.pass && s.sgpa != null).map(s => s.sgpa);
    out.sgpaStats = stats(sg);
    out.pctStats = stats(R.students.map(s => s.pct));
    return out;
  }

  // Compare several analysed result sets; students matched by USN across sets give CGPA
  // Course outcome attainment (direct method, course level).
  // Level from the share of students reaching attTarget% of the maximum: >= attL3 -> 3, >= attL2 -> 2, >= attL1 -> 1, else 0.
  // Direct attainment = CIA level x attCiaW% + SEE level x (100 - attCiaW)%. Absent / not eligible count as not reaching the target.
  function attainment(R) {
    const r = R.rules, lv = p => p == null ? null : p >= r.attL3 ? 3 : p >= r.attL2 ? 2 : p >= r.attL1 ? 1 : 0, out = {};
    for (const S of Object.values(R.subjects)) {
      const cia = S.entries.filter(e => e.m.cia != null);
      const see = S.entries.filter(e => e.m.status !== 'NODATA' && e.m.status !== 'NE');
      const ciaPct = cia.length ? r2(cia.filter(e => e.m.cia >= e.m.ciaMax * r.attTarget / 100 - 1e-9).length / cia.length * 100) : null;
      const seePct = see.length ? r2(see.filter(e => e.m.see != null && e.m.see >= e.m.seeMax * r.attTarget / 100 - 1e-9).length / see.length * 100) : null;
      const ciaLv = lv(ciaPct), seeLv = lv(seePct);
      const direct = ciaLv == null || seeLv == null ? null : r2((ciaLv * r.attCiaW + seeLv * (100 - r.attCiaW)) / 100);
      out[S.code] = { code: S.code, n: S.entries.length, ciaPct, seePct, ciaLv, seeLv, direct, met: direct != null && direct >= r.attGoal };
    }
    return out;
  }
  // Grace-mark / moderation simulator. Only SEE failures can be moderated (not CIA-ineligible, absent or malpractice).
  // perSubject: most grace marks in one subject; total: most grace marks for one student in all.
  function moderation(R, perSubject, total) {
    const r = R.rules, cleared = [], partial = [], bySubject = {};
    for (const s of R.students) {
      if (s.pass) continue;
      const items = s.failed.map(m => ({ m, short: m.status === 'SEE' ? Math.max(1, Math.ceil(m.seeMax * r.seeMinPct / 100 - m.see - 1e-9)) : null }));
      const fixable = items.filter(x => x.short != null && x.short <= perSubject);
      const sum = fixable.reduce((a, x) => a + x.short, 0);
      if (fixable.length === items.length && sum <= total) {
        cleared.push({ st: s, grace: sum, items });
        for (const x of items) bySubject[x.m.code] = (bySubject[x.m.code] || 0) + 1;
      } else if (fixable.length) partial.push({ st: s, items: fixable, left: items.length - fixable.length, reason: fixable.length < items.length ? 'Other failures cannot be moderated' : `Needs ${sum} marks in all (over the ${total}-mark limit)` });
    }
    const n = R.students.length, passed = R.students.filter(s => s.pass).length;
    const subjects = Object.values(R.subjects).map(S => ({ code: S.code, appeared: S.appeared, before: S.passPct, gain: bySubject[S.code] || 0,
      after: r2((S.passed + (bySubject[S.code] || 0)) / S.appeared * 100) })).filter(x => x.before < 100);
    return { cleared, partial, subjects, before: r2(passed / n * 100), after: r2((passed + cleared.length) / n * 100), graceUsed: cleared.reduce((a, c) => a + c.grace, 0) };
  }
  // Re-appear (supplementary) planning: who sits which paper, and which papers share students (must not be on the same day).
  function reappear(R) {
    const subj = {}, pair = {};
    for (const s of R.students) {
      if (s.pass) continue;
      const codes = s.failed.map(m => m.code).sort();
      for (const m of s.failed) {
        const x = subj[m.code] = subj[m.code] || { code: m.code, total: 0, SEE: 0, AB: 0, NSAR: 0, NE: 0, OTHER: 0, students: [] };
        x.total++; x[['SEE', 'AB', 'NSAR', 'NE'].includes(m.status) ? m.status : 'OTHER']++; x.students.push({ st: s, m });
      }
      for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) { const k = codes[i] + '|' + codes[j]; pair[k] = (pair[k] || 0) + 1; }
    }
    const clashes = Object.entries(pair).map(([k, n]) => { const [a, b] = k.split('|'); return { a, b, n }; }).sort((x, y) => y.n - x.n);
    // greedy day plan: papers that share a student go on different days
    const order = Object.values(subj).sort((a, b) => b.total - a.total), day = {};
    for (const x of order) { let d = 1; while (clashes.some(c => (c.a === x.code && day[c.b] === d) || (c.b === x.code && day[c.a] === d))) d++; day[x.code] = d; }
    return { subjects: order.map(x => Object.assign(x, { day: day[x.code] })), clashes, days: Math.max(0, ...Object.values(day)),
      byCount: [1, 2, 3].map(k => R.students.filter(s => !s.pass && (k === 3 ? s.failCount >= 3 : s.failCount === k)).length) };
  }
  function compare(list) {   // list: [{ title, R }]
    const sets = list.map(({ title, R }) => {
      const n = R.students.length, p = R.students.filter(s => s.pass);
      const sg = p.map(s => s.sgpa).filter(v => v != null);
      return { title, n, passed: p.length, passPct: n ? r2(p.length / n * 100) : 0, avgSgpa: sg.length ? r2(sg.reduce((a, b) => a + b, 0) / sg.length) : null,
        avgPct: r2(R.students.reduce((a, s) => a + (s.pct || 0), 0) / (n || 1)), subjects: Object.keys(R.subjects).length,
        distinction: R.students.filter(s => s.pass && s.pct >= 70).length };
    });
    const by = new Map();
    list.forEach(({ R }, i) => R.students.forEach(s => {
      if (!s.usn) return;
      if (!by.has(s.usn)) by.set(s.usn, { usn: s.usn, name: s.name, sems: [] });
      const credits = s.marks.reduce((a, m) => a + (m.cr || 0), 0);
      const cp = s.marks.reduce((a, m) => a + (m.cr || 0) * (m.pass ? (m.gp != null ? m.gp : m.gpCalc) : 0), 0);
      by.get(s.usn).sems[i] = { sgpa: s.sgpa, pass: s.pass, credits, cp, fails: s.failCount };
    }));
    const students = [...by.values()].filter(x => x.sems.filter(Boolean).length >= 2).map(x => {
      const done = x.sems.filter(Boolean);
      const credits = done.reduce((a, d) => a + d.credits, 0), cp = done.reduce((a, d) => a + d.cp, 0);
      const backlogs = done.reduce((a, d) => a + d.fails, 0);
      const sg = x.sems.map(d => d && d.sgpa != null ? d.sgpa : null);
      const known = sg.filter(v => v != null);
      return Object.assign(x, { cgpa: backlogs ? null : (credits ? r2(cp / credits) : null), backlogs, trend: known.length >= 2 ? r2(known[known.length - 1] - known[0]) : null });
    });
    return { sets, students };
  }

  root.RAAnalysis = { attainment, moderation, reappear, insights, compare, stats, pearson, analyze, DEFAULT_RULES, AREAS, REASON, BANDS, sgpaGrade, pctClass, gpFromTotal, areaOf };
  if (typeof module !== 'undefined') module.exports = root.RAAnalysis;
})(typeof window !== 'undefined' ? window : globalThis);
