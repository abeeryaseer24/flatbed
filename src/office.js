// Word and Excel files built from the text read on each page.
import { zip } from './zip.js';

const xml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', PKG = 'http://schemas.openxmlformats.org/package/2006', OFF = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument';
const types = list => `${X}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${list.map(([p, t]) => `<Override PartName="${p}" ContentType="${CT}.${t}+xml"/>`).join('')}</Types>`;
const rels = list => `${X}<Relationships xmlns="${PKG}/relationships">${list.map(([t, to], i) => `<Relationship Id="rId${i + 1}" Type="${OFF}/${t}" Target="${to}"/>`).join('')}</Relationships>`;

export function docx(texts) {
  const para = t => `<w:p>${t.split('\n').map((l, i) => `<w:r>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xml(l)}</w:t></w:r>`).join('')}</w:p>`;
  const body = texts.map(t => (t.trim() ? t.trim().split(/\n\s*\n/).map(para).join('') : '<w:p/>')).join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  return zip([
    ['[Content_Types].xml', types([['/word/document.xml', 'wordprocessingml.document.main']])], ['_rels/.rels', rels([['officeDocument', 'word/document.xml']])],
    ['word/document.xml', `${X}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]);
}

// Groups words into a grid: lines become rows, wide gaps start a new cell, and
// cells that begin near the same place share a column.
export function table(words) {
  const lines = [];
  for (const w of [...words].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const mid = (w.y0 + w.y1) / 2, l = lines.find(x => mid > x.y0 && mid < x.y1); if (l) { l.words.push(w); } else lines.push({ y0: w.y0, y1: w.y1, words: [w] });
  }
  const cells = [];
  lines.forEach((l, r) => {
    const h = l.y1 - l.y0; let cell = null;
    for (const w of l.words.sort((a, b) => a.x0 - b.x0)) { if (cell && w.x0 - cell.x1 < h * 0.9) { cell.text += ` ${w.text}`; cell.x1 = w.x1; } else { cell = { r, x0: w.x0, x1: w.x1, h, text: w.text }; cells.push(cell); } }
  });
  // Headings and sentences run across several columns, so only rows with more
  // than one cell decide where the columns are.
  const alone = c => cells.filter(x => x.r === c.r).length === 1, cols = [], some = cells.some(c => !alone(c));
  for (const c of cells.filter(x => !some || !alone(x)).sort((a, b) => a.x0 - b.x0)) { const k = cols.find(x => c.x0 < x.x1 && c.x1 > x.x0); if (k) { k.x0 = Math.min(k.x0, c.x0); k.x1 = Math.max(k.x1, c.x1); c.col = k; } else { c.col = { x0: c.x0, x1: c.x1 }; cols.push(c.col); } }
  for (const c of cells) c.col ||= cols.reduce((a, b) => (Math.abs(b.x0 - c.x0) < Math.abs(a.x0 - c.x0) ? b : a));
  cols.sort((a, b) => a.x0 - b.x0);
  const rows = lines.map(() => cols.map(() => ''));
  for (const c of cells) { const k = cols.indexOf(c.col); rows[c.r][k] = rows[c.r][k] ? `${rows[c.r][k]} ${c.text}` : c.text; }
  return rows;
}
const letters = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const number = t => (/^-?(\d{1,3}(,\d{3})+|\d{1,14})(\.\d+)?$/.test(t) && !/^-?0\d/.test(t) ? t.replace(/,/g, '') : null);
export function xlsx(sheets) { // sheets: arrays of rows
  const sheet = rows => `${X}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((t, k) => { if (!t) return ''; const ref = letters(k) + (i + 1), v = number(t); return v !== null ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(t)}</t></is></c>`; }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zip([
    ['[Content_Types].xml', types([['/xl/workbook.xml', 'spreadsheetml.sheet.main'], ...sheets.map((_, i) => [`/xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'])])], ['_rels/.rels', rels([['officeDocument', 'xl/workbook.xml']])],
    ['xl/workbook.xml', `${X}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFF}"><sheets>${sheets.map((_, i) => `<sheet name="Page ${i + 1}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', rels(sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]))], ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)]),
  ]);
}
