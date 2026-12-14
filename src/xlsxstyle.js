/* Minimal .xlsx writer with cell colours (the bundled SheetJS build cannot write styles).
 * RAXlsx.build(sheets) -> Uint8Array
 *   sheets: [{ name, rows: [[cell, ...], ...], cols: [width, ...], freeze: { rows, cols }, filterRow }]
 *   cell:   value (string / number / null) or { v: value, s: preset name or style descriptor (see PRESETS) }
 * A .xlsx file is a zip of XML parts; files are stored uncompressed. */
(function (root) {
  'use strict';
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = s => new TextEncoder().encode(s);

  function zip(files) {
    const parts = [], central = []; let off = 0;
    for (const f of files) {
      const name = enc(f.name), d = enc(f.text), crc = crc32(d);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, d);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + d.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    const all = parts.concat(central, [new Uint8Array(e.buffer)]), out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const colName = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  /* Styles: a cell's s is a preset name or a descriptor
   *   { b, i, sz, color, fill, border: 'thin'|'red'|'none'|'bottom', h: 'left'|'center'|'right', v: 'top'|'center', wrap, fmt: '0.00'|'0.0%'|..., indent }
   * Colours are 6-digit hex. Descriptors are collected per workbook and de-duplicated. */
  const PRESETS = {
    '': { border: 'thin' }, plain: {}, bold: { b: 1 },
    head: { b: 1, fill: 'DDE5F0', border: 'thin', v: 'center', wrap: 1 },
    red: { color: '9C0006', fill: 'FFC7CE', border: 'red' }, green: { color: '006100', fill: 'C6EFCE', border: 'thin' }, yellow: { color: '9C5700', fill: 'FFEB9C', border: 'thin' },
    title: { b: 1, sz: 14 }, note: { i: 1, sz: 10, color: '555555', wrap: 1, v: 'top' }, wrap: { border: 'thin', wrap: 1, v: 'top' },
    redwrap: { color: '9C0006', fill: 'FFC7CE', border: 'thin', wrap: 1, v: 'top' }, greenwrap: { color: '006100', fill: 'C6EFCE', border: 'thin', wrap: 1, v: 'top' },
  };
  const BUILTIN_FMT = { '0': 1, '0.00': 2, '#,##0': 3, '0%': 9, '0.00%': 10 };
  const BORDERS = {
    none: '<border><left/><right/><top/><bottom/><diagonal/></border>',
    thin: '<border><left style="thin"><color rgb="FFD5DCE6"/></left><right style="thin"><color rgb="FFD5DCE6"/></right><top style="thin"><color rgb="FFD5DCE6"/></top><bottom style="thin"><color rgb="FFD5DCE6"/></bottom><diagonal/></border>',
    red: '<border><left style="medium"><color rgb="FF9C0006"/></left><right style="medium"><color rgb="FF9C0006"/></right><top style="medium"><color rgb="FF9C0006"/></top><bottom style="medium"><color rgb="FF9C0006"/></bottom><diagonal/></border>',
    bottom: '<border><left/><right/><top/><bottom style="medium"><color rgb="FF1F3864"/></bottom><diagonal/></border>',
  };
  function styleBook() {
    const fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
    const borders = ['none', 'thin', 'red', 'bottom'], fmts = [], xfs = [], index = new Map();
    const idx = (arr, x) => { let i = arr.indexOf(x); if (i < 0) { arr.push(x); i = arr.length - 1; } return i; };
    function id(s) {
      const d = typeof s === 'string' || s == null ? (PRESETS[s || ''] || PRESETS['']) : s, key = JSON.stringify(d);
      if (index.has(key)) return index.get(key);
      const font = idx(fonts, `<font>${d.b ? '<b/>' : ''}${d.i ? '<i/>' : ''}<sz val="${d.sz || 11}"/>${d.color ? `<color rgb="FF${d.color}"/>` : ''}<name val="Calibri"/></font>`);
      const fill = d.fill ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${d.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
      const border = Math.max(0, borders.indexOf(d.border || 'none'));
      let fmt = 0; if (d.fmt) fmt = BUILTIN_FMT[d.fmt] != null ? BUILTIN_FMT[d.fmt] : 164 + idx(fmts, d.fmt);
      const hz = d.h || (d.indent ? 'left' : ''), al = hz || d.v || d.wrap || d.indent ? `<alignment${hz ? ` horizontal="${hz}"` : ''}${d.v ? ` vertical="${d.v}"` : ''}${d.wrap ? ' wrapText="1"' : ''}${d.indent ? ` indent="${d.indent}"` : ''}/>` : '';
      xfs.push(`<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ' applyAlignment="1">' + al + '</xf>' : '/>'}`);
      index.set(key, xfs.length - 1); return xfs.length - 1;
    }
    id('plain');   // style 0 = no border, so empty areas stay clean
    const xml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X(f)}"/>`).join('')}</numFmts>` : ''}
<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills>
<borders count="${borders.length}">${borders.map(b => BORDERS[b]).join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    return { id, xml };
  }

  /* Sheet options: rows, cols (widths), freeze {rows, cols}, filterRow, merges [[r1, c1, r2, c2]] (0-based),
   * heights {row: points}, cf [{ ref: 'K5:K30', type: 'dataBar', color, min, max } | { ref, type: 'colorScale', colors: [low, mid, high] }],
   * tab (colour), grid: false (hide gridlines), landscape, zoom */
  function sheetXml(sh, st) {
    const H = sh.heights || {};
    const rows = sh.rows.map((row, r) => `<row r="${r + 1}"${H[r] ? ` ht="${H[r]}" customHeight="1"` : ''}>${(row || []).map((cell, c) => {
      const o = cell !== null && typeof cell === 'object' && !(cell instanceof Date) ? cell : { v: cell };
      const ref = colName(c) + (r + 1), si = st.id(o.s), v = o.v;
      if (v == null || v === '') return si ? `<c r="${ref}" s="${si}"/>` : '';
      if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${si}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${si}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const fr = sh.freeze || {}, view = `<sheetView workbookViewId="0"${sh.grid === false ? ' showGridLines="0"' : ''}${sh.zoom ? ` zoomScale="${sh.zoom}" zoomScaleNormal="${sh.zoom}"` : ''}${sh.active ? ' tabSelected="1"' : ''}`;
    const pane = fr.rows || fr.cols
      ? `<sheetViews>${view}><pane ${fr.cols ? `xSplit="${fr.cols}" ` : ''}${fr.rows ? `ySplit="${fr.rows}" ` : ''}topLeftCell="${colName(fr.cols || 0)}${(fr.rows || 0) + 1}" activePane="${fr.rows && fr.cols ? 'bottomRight' : fr.rows ? 'bottomLeft' : 'topRight'}" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews>${view}/></sheetViews>`;
    const cols = sh.cols && sh.cols.length ? `<cols>${sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    const width = Math.max(1, ...sh.rows.map(r => (r || []).length));
    const filter = sh.filterRow != null ? `<autoFilter ref="A${sh.filterRow + 1}:${colName(width - 1)}${sh.rows.length}"/>` : '';
    const merges = sh.merges && sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(([r1, c1, r2, c2]) => `<mergeCell ref="${colName(c1)}${r1 + 1}:${colName(c2)}${r2 + 1}"/>`).join('')}</mergeCells>` : '';
    let pr = 0;
    const cf = (sh.cf || []).map(f => f.type === 'dataBar'
      ? `<conditionalFormatting sqref="${f.ref}"><cfRule type="dataBar" priority="${++pr}"><dataBar><cfvo type="${f.min != null ? 'num' : 'min'}"${f.min != null ? ` val="${f.min}"` : ''}/><cfvo type="${f.max != null ? 'num' : 'max'}"${f.max != null ? ` val="${f.max}"` : ''}/><color rgb="FF${f.color || '6FA8DC'}"/></dataBar></cfRule></conditionalFormatting>`
      : `<conditionalFormatting sqref="${f.ref}"><cfRule type="colorScale" priority="${++pr}"><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/>${f.colors.map(c => `<color rgb="FF${c}"/>`).join('')}</colorScale></cfRule></conditionalFormatting>`).join('');
    const sheetPr = sh.tab || sh.landscape ? `<sheetPr>${sh.tab ? `<tabColor rgb="FF${sh.tab}"/>` : ''}${sh.landscape ? '<pageSetUpPr fitToPage="1"/>' : ''}</sheetPr>` : '';
    const page = `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>${sh.landscape ? '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' : ''}`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheetPr}${pane}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows}</sheetData>${filter}${merges}${cf}${page}</worksheet>`;
  }

  function build(sheets) {
    const names = sheets.map((s, i) => (String(s.name || 'Sheet' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31)));
    const files = [
      { name: '[Content_Types].xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { name: '_rels/.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: 'xl/workbook.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${(() => { const d = sheets.map((s, i) => s.filterRow != null ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${X(names[i]).replace(/'/g, "''")}'!$A$${s.filterRow + 1}:$${colName(Math.max(1, ...s.rows.map(r => r.length)) - 1)}$${s.rows.length}</definedName>` : '').join(''); return d ? `<definedNames>${d}</definedNames>` : ''; })()}</workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    ];
    const st = styleBook(), parts = sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: sheetXml(s, st) }));
    return zip(files.concat([{ name: 'xl/styles.xml', text: st.xml() }], parts));
  }
  function download(sheets, filename) {
    const blob = new Blob([build(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  root.RAXlsx = { build, download };
  if (typeof module !== 'undefined') module.exports = root.RAXlsx;
})(typeof window !== 'undefined' ? window : globalThis);
