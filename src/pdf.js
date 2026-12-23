// Small PDF writer: one JPEG per page, with an optional invisible text layer
// so the file can be searched and copied from.
const enc = new TextEncoder();
const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };
const n = v => Number(v.toFixed(2)).toString();
const latin = s => [...s].filter(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) <= 255 && !(c.charCodeAt(0) > 126 && c.charCodeAt(0) < 160)).join('');
const literal = s => `(${latin(s).replace(/[\\()]/g, '\\$&').replace(/[\u00a0-\u00ff]/g, c => `\\${c.charCodeAt(0).toString(8)}`)})`;
// Helvetica advance widths for 32..126, in thousandths.
const HW = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const width = s => [...s].reduce((t, c) => t + (HW[c.charCodeAt(0) - 32] ?? 556), 0) / 1000;

// per: how many pages share a sheet, 1, 2 or 4.
// pages: [{jpeg: Uint8Array, width, height, grey, words: [{text, x0, y0, x1, y1}]}]
export function buildPdf(pages, { size = 'a4', title = 'Scan', date = new Date(), per = 1 } = {}) {
  const parts = [], offsets = []; let at = 0;
  const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); at += b.length; };
  const obj = (id, body, stream) => { offsets[id] = at; push(`${id} 0 obj\n${body}\n`); if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); } push('endobj\n'); };
  push('%PDF-1.5\n'); push(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const many = per > 1, sheets = []; for (let i = 0; i < pages.length; i += per) sheets.push(pages.slice(i, i + per));
  let next = 5; const kids = sheets.map(g => { const id = next; next += 2 + g.length; return id; });
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${sheets.length} /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const hex = [0xfeff, ...Array.from({ length: title.length }, (_, i) => title.charCodeAt(i))].map(c => c.toString(16).padStart(4, '0')).join('');
  obj(4, `<< /Title <${hex}> /Producer (Flatbed) /CreationDate (D:${date.toISOString().replace(/\D/g, '').slice(0, 14)}Z) >>`);
  sheets.forEach((group, i) => {
    const id = kids[i], wide = pages.filter(p => p.width > p.height).length > pages.length / 2, one = group[0];
    let [W, H] = SIZES[many && !SIZES[size] ? 'a4' : size] || one.points || [one.width * 0.36, one.height * 0.36]; // 200 dpi when fitted to the page
    if (many ? (per === 2) !== wide : SIZES[size] && one.width > one.height) [W, H] = [H, W];
    const cols = !many ? 1 : per === 4 || !wide ? 2 : 1, rows = many ? per / cols : 1, edge = many ? 20 : 0, gap = many ? 14 : 0, cw = (W - 2 * edge - gap * (cols - 1)) / cols, ch = (H - 2 * edge - gap * (rows - 1)) / rows;
    let c = '', texts = '';
    group.forEach((p, k) => {
      const s = Math.min(cw / p.width, ch / p.height), w = p.width * s, h = p.height * s, x = edge + (k % cols) * (cw + gap) + (cw - w) / 2, y = H - edge - Math.floor(k / cols) * (ch + gap) - ch + (ch - h) / 2;
      c += `q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(y)} cm /Im${k} Do Q\n`; if (many) c += `q 0.75 G 0.5 w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re S Q\n`;
      for (const t of (p.words || []).filter(t => latin(t.text).trim())) {
        const fs = Math.max(1, (t.y1 - t.y0) * s), txt = latin(t.text), stretch = (((t.x1 - t.x0) * s) / (width(txt) * fs || 1)) * 100;
        texts += `/F ${n(fs)} Tf ${n(Math.min(1000, Math.max(5, stretch)))} Tz 1 0 0 1 ${n(x + t.x0 * s)} ${n(y + h - t.y1 * s + fs * 0.2)} Tm ${literal(`${t.text} `)} Tj\n`;
      }
    });
    if (texts) c += `BT 3 Tr\n${texts}ET\n`;
    const body = enc.encode(c);
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Resources << /XObject << ${group.map((_, k) => `/Im${k} ${id + 2 + k} 0 R`).join(' ')} >> /Font << /F 3 0 R >> >> /Contents ${id + 1} 0 R >>`);
    obj(id + 1, `<< /Length ${body.length} >>`, body);
    group.forEach((p, k) => obj(id + 2 + k, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /${p.grey ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg));
  });
  const start = at, count = offsets.length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  const out = new Uint8Array(at); let o = 0; for (const b of parts) { out.set(b, o); o += b.length; }
  return out;
}
export function jpegInfo(b) { // size and channel count from the frame header
  for (let i = 2; i < b.length;) {
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m >= 0xc0 && m <= 0xc2) return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8], grey: b[i + 9] === 1 };
    i += 2 + len;
  }
  throw new Error('Not a JPEG');
}
