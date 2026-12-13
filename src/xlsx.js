// Minimal .xlsx writer (Office Open XML) on top of fflate's zip. Writes text and numbers,
// a bold frozen header row with filter buttons, and column widths. No parsing, no formulas.
// Used by src/app.html (inlined at build time) and by tests/xlsx.test.mjs.
(function (root) {
  const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  // strip characters XML 1.0 does not allow, then escape
  const xesc = (v) => String(v).replace(/[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const safeSheetName = (n, used) => {
    let s = String(n).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Sheet';
    let k = s, i = 2;
    while (used.has(k)) k = s.slice(0, 28) + ' ' + i++;
    used.add(k);
    return k;
  };
  // visual width of a value: Thai combining marks take no space, wide chars ~2
  const textWidth = (v) => { let w = 0; for (const ch of String(v)) { const c = ch.codePointAt(0); if ((c >= 0x0E31 && c <= 0x0E3A && c !== 0x0E32 && c !== 0x0E33) || (c >= 0x0E47 && c <= 0x0E4E)) continue; w += c > 0x2E80 ? 2 : 1; } return w; };

  function sheetXml(rows) {
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const widths = Array.from({ length: width }, (_, c) => Math.min(60, Math.max(8, ...rows.slice(0, 500).map((r) => (r[c] == null ? 0 : textWidth(r[c]) + 2)))));
    const out = [XML_HEAD, '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'];
    if (rows.length > 1) out.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
    if (width) out.push('<cols>' + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>');
    out.push('<sheetData>');
    rows.forEach((r, ri) => {
      out.push(`<row r="${ri + 1}">`);
      r.forEach((v, ci) => {
        if (v == null || v === '') return;
        const ref = colName(ci) + (ri + 1), s = ri === 0 ? ' s="1"' : '';
        if (typeof v === 'number' && Number.isFinite(v)) out.push(`<c r="${ref}"${s}><v>${v}</v></c>`);
        else out.push(`<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xesc(v)}</t></is></c>`);
      });
      out.push('</row>');
    });
    out.push('</sheetData>');
    if (rows.length > 1 && width) out.push(`<autoFilter ref="A1:${colName(width - 1)}${rows.length}"/>`);
    out.push('</worksheet>');
    return out.join('');
  }

  /** sheets: [{ name, rows: [[header…], [cell…], …] }] → Uint8Array of an .xlsx file */
  function buildXlsx(sheets, fflate) {
    const used = new Set();
    const named = sheets.map((s) => ({ name: safeSheetName(s.name, used), rows: s.rows }));
    const enc = (s) => fflate.strToU8(s);
    const files = {
      '[Content_Types].xml': enc(XML_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        named.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
        '</Types>'),
      '_rels/.rels': enc(XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      'xl/workbook.xml': enc(XML_HEAD + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        named.map((s, i) => `<sheet name="${xesc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets>' +
        '</workbook>'),
      'xl/_rels/workbook.xml.rels': enc(XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        named.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${named.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
      'xl/styles.xml': enc(XML_HEAD + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF002452"/></patternFill></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'),
    };
    named.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = enc(sheetXml(s.rows)); });
    return fflate.zipSync(files, { level: 6 });
  }

  root.buildXlsx = buildXlsx;
  if (typeof module !== 'undefined') module.exports = { buildXlsx };
})(typeof window !== 'undefined' ? window : globalThis);
