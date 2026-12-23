// Work on whole PDF files. Merging, picking pages and adding a password keep the
// original pages as they are; reading a PDF in turns each page into a picture.
const at = p => new URL(`../vendor/pdf/${p}`, import.meta.url).href;
const lib = () => import('../vendor/pdf/pdf-lib.js');
let reader;
const pdfjs = () => (reader ||= import('../vendor/pdf/pdf.js').then(m => { if (typeof window !== 'undefined') m.GlobalWorkerOptions.workerSrc = at('pdf.worker.js'); return m; }));

// getPassword(wrong) is asked for a password when the file has one; null gives up.
export async function openPdf(bytes, getPassword) {
  const { getDocument, PasswordResponses } = await pdfjs(), task = getDocument({ data: bytes.slice(), standardFontDataUrl: at('fonts/'), isEvalSupported: false });
  let stopped = false;
  task.onPassword = async (give, why) => { const p = await getPassword(why === PasswordResponses.INCORRECT_PASSWORD); if (p == null) { stopped = true; task.destroy(); } else give(p); };
  try { return await task.promise; } catch (e) { if (stopped) return null; throw e; }
}
// Draws one page and collects its words, in pixels of the picture.
export async function drawPage(pdf, n, long = 2200) {
  const page = await pdf.getPage(n), one = page.getViewport({ scale: 1 }), scale = Math.min(6, long / Math.max(one.width, one.height)), view = page.getViewport({ scale });
  const c = document.createElement('canvas'); c.width = Math.round(view.width); c.height = Math.round(view.height);
  const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: view }).promise;
  const words = [], lines = []; let y = null;
  for (const it of (await page.getTextContent()).items) {
    if (it.str?.trim()) {
      const [a, b, , , e, f] = it.transform, [x0, y1] = view.convertToViewportPoint(e, f), size = Math.hypot(a, b) * scale;
      if (Math.abs(b) < Math.abs(a) * 0.05 && page.rotate === 0) { // upright text only
        const wide = it.width * scale, total = it.str.length; let k = 0;
        for (const part of it.str.split(/(\s+)/)) { if (part.trim()) words.push({ text: part, x0: x0 + (wide * k) / total, x1: x0 + (wide * (k + part.length)) / total, y0: y1 - size, y1: y1 + size * 0.2 }); k += part.length; }
      }
      if (y === null || Math.abs(y1 - y) > size * 0.6) lines.push(it.str); else lines[lines.length - 1] += it.str;
      y = y1;
    } else if (it.str && lines.length) lines[lines.length - 1] += it.str;
  }
  page.cleanup();
  return { canvas: c, text: lines.join('\n').trim(), words };
}
const load = async bytes => { const { PDFDocument } = await lib(); return PDFDocument.load(bytes, { updateMetadata: false }); };
export async function mergePdfs(files) {
  const { PDFDocument } = await lib(), out = await PDFDocument.create();
  for (const f of files) { const src = await load(f); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); }
  return out.save();
}
export const pageCount = async bytes => (await load(bytes)).getPageCount();
// "1-3, 6" -> [0, 1, 2, 5], or null when it does not make sense.
export function ranges(text, count) {
  const out = [];
  for (const part of text.split(',').map(s => s.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part); if (!m) return null;
    const a = +m[1], b = +(m[2] || m[1]); if (a < 1 || b < 1 || a > count || b > count) return null;
    for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) out.push(i - 1);
  }
  return out.length ? out : null;
}
export async function pickPages(bytes, list) {
  const { PDFDocument } = await lib(), out = await PDFDocument.create(), src = await load(bytes);
  (await out.copyPages(src, list)).forEach(p => out.addPage(p)); return out.save();
}

// ---------- password: AES-256, PDF 2.0 (revision 6) ----------
const join = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let n = 0; for (const x of a) { o.set(x, n); n += x.length; } return o; };
const random = n => crypto.getRandomValues(new Uint8Array(n)), hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const aesKey = k => crypto.subtle.importKey('raw', k, 'AES-CBC', false, ['encrypt']);
const cbc = async (key, iv, data, pad) => { const r = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key instanceof Uint8Array ? await aesKey(key) : key, data)); return pad ? r : r.subarray(0, data.length); };
const sha = async (n, d) => new Uint8Array(await crypto.subtle.digest(`SHA-${n}`, d));
async function hash(pw, salt, extra) { // algorithm 2.B
  let k = await sha(256, join(pw, salt, extra)), last = 0;
  for (let i = 0; i < 64 || last > i - 32; i++) {
    const one = join(pw, k, extra), many = new Uint8Array(one.length * 64); for (let j = 0; j < 64; j++) many.set(one, j * one.length);
    const e = await cbc(k.slice(0, 16), k.slice(16, 32), many); let m = 0; for (let j = 0; j < 16; j++) m += e[j];
    k = await sha([256, 384, 512][m % 3], e); last = e[e.length - 1];
  }
  return k.slice(0, 32);
}
export async function protect(bytes, password) {
  const { PDFHexString, PDFString, PDFDict, PDFArray, PDFRawStream, PDFName } = await lib(), doc = await load(bytes), ctx = doc.context;
  const pw = new TextEncoder().encode(password.normalize('NFKC')).slice(0, 127), owner = random(24), file = random(32), none = new Uint8Array(0), zero = new Uint8Array(16), key = await aesKey(file);
  const us = random(16), U = join(await hash(pw, us.slice(0, 8), none), us), UE = await cbc(await hash(pw, us.slice(8), none), zero, file);
  const os = random(16), O = join(await hash(owner, os.slice(0, 8), U), os), OE = await cbc(await hash(owner, os.slice(8), U), zero, file);
  const Perms = await cbc(file, zero, join(new Uint8Array([0xfc, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 84, 97, 100, 98]), random(4)));
  const seal = async d => { const iv = random(16); return join(iv, await cbc(key, iv, d, true)); };
  const text = v => v instanceof PDFString || v instanceof PDFHexString, enc = async v => PDFHexString.of(hex(await seal(v.asBytes())));
  async function walk(o) {
    if (o instanceof PDFRawStream) { await walk(o.dict); o.contents = await seal(o.contents); } else if (o instanceof PDFDict) { for (const [k, v] of o.entries()) if (text(v)) o.set(k, await enc(v)); else await walk(v); } else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) { const v = o.get(i); if (text(v)) o.set(i, await enc(v)); else await walk(v); }
  }
  for (const [ref, o] of ctx.enumerateIndirectObjects()) if (text(o)) ctx.assign(ref, await enc(o)); else await walk(o);
  const h = b => PDFHexString.of(hex(b)), name = PDFName.of('StdCF');
  ctx.trailerInfo.Encrypt = ctx.register(ctx.obj({ Filter: 'Standard', V: 5, R: 6, Length: 256, P: -4, O: h(O), U: h(U), OE: h(OE), UE: h(UE), Perms: h(Perms), EncryptMetadata: true, CF: { StdCF: { AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 } }, StmF: name, StrF: name }));
  const id = h(random(16)); ctx.trailerInfo.ID = ctx.obj([id, id]); ctx.header = (await lib()).PDFHeader.forVersion(2, 0);
  return doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
}
