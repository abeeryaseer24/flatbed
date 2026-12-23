// Tools: everything Flatbed can do, by task.
import { h, row, dialog, toast, askText, pickFiles, bytes, fileName, choice } from '../ui.js';
import * as db from '../store.js';
import { go, tabs, addFiles, count } from '../app.js';
import { pickDoc } from '../pick.js';
import { exportDialog, delivery } from '../export.js';
import { mergePdfs, pickPages, pageCount, protect, ranges, openPdf, drawPage } from '../pdfkit.js';
import { buildPdf, jpegInfo } from '../pdf.js';
import { draw, toJpeg } from '../imaging.js';
import { textDialog } from '../text.js';

const PDF = 'application/pdf,.pdf', data = async f => new Uint8Array(await f.arrayBuffer()), base = f => f.name.replace(/\.pdf$/i, ''), pdf = (b, name) => new File([b], `${fileName(name)}.pdf`, { type: 'application/pdf' });
const locked = e => /encrypt/i.test(e?.message || '') ? 'That PDF has a password. Remove it first with Remove password.' : 'That file could not be read as a PDF.';
// A dialog for making one new PDF. work(say) returns the file and a note.
function job(title, work, ...body) {
  const note = h('p', { class: 'note', role: 'status' }), out = delivery(() => d.close()); let turn = 0;
  const d = dialog(title, ...body, note, out.el); d.addEventListener('close', () => { turn++; });
  const run = async () => { const mine = ++turn; out.set(null); note.textContent = 'Working'; try { const r = await work(t => { if (mine === turn) note.textContent = t; return mine === turn; }); if (mine !== turn || !r) return; out.set([r[0]]); note.textContent = r[1]; } catch (e) { console.warn(e); if (mine === turn) note.textContent = locked(e); } };
  return { run, d, note };
}
async function repack(file, long, quality, say, password = null) { // redraws every page as a picture, keeping its text layer
  const doc = await openPdf(await data(file), async wrong => (password && !wrong ? password : askText('Password needed', { type: 'password', label: 'PDF password', ok: 'Open', note: wrong ? 'That password is not right.' : `${file.name} is locked.` }))); if (!doc) return null;
  const parts = []; try { for (let i = 1; i <= doc.numPages; i++) { if (!say(`Page ${i} of ${doc.numPages}`)) return null; const p = await drawPage(doc, i, long), jpeg = new Uint8Array(await (await toJpeg(draw(p.canvas), quality)).arrayBuffer()), one = (await doc.getPage(i)).getViewport({ scale: 1 }); parts.push({ jpeg, ...jpegInfo(jpeg), words: p.words, points: [one.width, one.height] }); p.canvas.width = 0; } } finally { doc.destroy(); }
  return buildPdf(parts, { size: 'fit', title: base(file) });
}
const TOOLS = {
  async merge() {
    let files = await pickFiles(PDF, true); if (!files.length) return;
    const list = h('div', { class: 'rows' }), show = () => list.replaceChildren(...files.map((f, i) => h('div', { class: 'row' }, h('span', { class: 'grow' }, h('strong', {}, f.name), h('small', {}, bytes(f.size))), i ? h('button', { type: 'button', class: 'link', 'aria-label': `Move ${f.name} up`, onclick: () => { [files[i - 1], files[i]] = [files[i], files[i - 1]]; show(); j.run(); } }, 'Up') : '')), h('button', { type: 'button', class: 'link', onclick: async () => { files = [...files, ...await pickFiles(PDF, true)]; show(); j.run(); } }, 'Add more files'));
    const j = job('Merge PDFs', async () => { if (files.length < 2) { j.note.textContent = 'Add at least one more file.'; return null; } const b = await mergePdfs(await Promise.all(files.map(data))); return [pdf(b, `${base(files[0])} merged`), `${count(await pageCount(b))}, ${bytes(b.length)}. Files join in this order.`]; }, list); show(); j.run();
  },
  async split() {
    const [f] = await pickFiles(PDF); if (!f) return; const b = await data(f); let n; try { n = await pageCount(b); } catch (e) { toast(locked(e)); return; }
    const input = h('input', { class: 'field', value: n > 1 ? `1-${Math.ceil(n / 2)}` : '1', 'aria-label': 'Pages to keep', inputMode: 'text', oninput: () => j.run() });
    const j = job('Extract pages', async () => { const r = ranges(input.value, n); if (!r) { j.note.textContent = `Type pages from 1 to ${n}, for example 1-3, 5.`; return null; } const out = await pickPages(b, r); return [pdf(out, `${base(f)} pages ${input.value}`), `${count(r.length)} of ${n}, ${bytes(out.length)}.`]; }, h('label', { class: 'labelled' }, h('span', {}, 'Pages to keep'), input)); j.run();
  },
  async squeeze() {
    const [f] = await pickFiles(PDF); if (!f) return; let level = 'medium'; const SET = { light: [2000, 0.72], medium: [1500, 0.6], strong: [1100, 0.45] };
    const j = job('Compress PDF', async say => { const b = await repack(f, ...SET[level], say); return b && [pdf(b, `${base(f)} small`), b.length < f.size ? `${bytes(f.size)} is now ${bytes(b.length)}. Pages become pictures; the text can still be searched.` : `This would be ${bytes(b.length)}, no smaller than the original ${bytes(f.size)}.`]; }, choice('Compression', [['light', 'Light'], ['medium', 'Medium'], ['strong', 'Strong']], level, v => { level = v; j.run(); })); j.run();
  },
  async lock() {
    const [f] = await pickFiles(PDF); if (!f) return; const pw = await askText('Add password', { label: 'New password', ok: 'Protect', note: 'Write it down. Nobody can open the file without it.' }); if (!pw) return;
    job('Add password', async () => { const b = await protect(await data(f), pw); return [pdf(b, `${base(f)} locked`), `${bytes(b.length)}. Protected with AES-256.`]; }).run();
  },
  async unlock() { const [f] = await pickFiles(PDF); if (f) job('Remove password', async say => { const b = await repack(f, 2200, 0.85, say); return b && [pdf(b, `${base(f)} unlocked`), `${bytes(b.length)}. Pages are saved as pictures with their text.`]; }).run(); },
  async text() { const id = await pickDoc('Get text from', { create: null }); if (id) { const d = await db.getDoc(id); textDialog(d, d.pages); } },
  sign: () => markup('Sign', 'sign'), draw: () => markup('Mark up', 'pen'), hide: () => markup('Black out', 'cover'),
  word: () => out('To Word', { kind: 'docx' }), excel: () => out('To Excel', { kind: 'xlsx' }), images: () => out('To images', { kind: 'jpg' }), long: () => out('Long image', { kind: 'long' }), stamp: () => out('Watermark', { focus: 'watermark' }),
  async photos() { const f = await pickFiles('image/*', true), id = f.length && await addFiles(f); if (id) go(`#/doc/${id}`); }, async pdf() { const f = await pickFiles(PDF, true), id = f.length && await addFiles(f); if (id) go(`#/doc/${id}`); },
};
async function out(title, opt) { const id = await pickDoc(title); if (id) exportDialog(await db.getDoc(id), opt); }
async function markup(title, tool) {
  const id = await pickDoc(title); if (!id) return; const d = await db.getDoc(id), open = p => go(`#/doc/${id}/page/${p}/mark/${tool}`); if (d.pages.length === 1) { open(d.pages[0]); return; }
  const n = await askText('Which page?', { value: '1', label: `Page, 1 to ${d.pages.length}`, ok: 'Open', props: { inputMode: 'numeric' }, check: v => (d.pages[v - 1] ? '' : `Choose a page from 1 to ${d.pages.length}.`) }); if (n) open(d.pages[n - 1]);
}
export const fileTool = name => TOOLS[name]();

const GROUPS = [
  ['Scan', [['page', 'Document', 'Many pages, one after another', '#/scan/doc'], ['id', 'ID card', 'Both sides on one page, true size', '#/scan/id'], ['passport', 'Passport', 'Placed on an A4 page', '#/scan/passport'], ['book', 'Book', 'One photo becomes two pages', '#/scan/book'], ['qr', 'QR code', 'From the camera or a picture', '#/scan/qr']]],
  ['Import', [['photos', 'Photos', 'Straightened and cleaned', 'photos'], ['pdf', 'PDF', 'Each page becomes a page you can edit', 'pdf']]],
  ['Convert', [['word', 'To Word', 'The text of each page', 'word'], ['sheet', 'To Excel', 'Tables, by column', 'excel'], ['photos', 'To images', 'One JPG per page', 'images'], ['long', 'Long image', 'All pages in one picture', 'long'], ['text', 'Get text', 'English and Bangla', 'text']]],
  ['Edit', [['sign', 'Sign', 'Draw it once, use it again', 'sign'], ['pen', 'Mark up', 'Pen, highlighter and text', 'draw'], ['cover', 'Black out', 'Hides words for good in exports', 'hide'], ['stamp', 'Watermark', 'Across every page', 'stamp']]],
  ['PDF files', [['merge', 'Merge', 'Several PDFs into one', 'merge'], ['split', 'Extract pages', 'Keep only the pages you need', 'split'], ['squeeze', 'Compress', 'Make a scan smaller', 'squeeze'], ['lock', 'Add password', 'AES-256', 'lock'], ['unlock', 'Remove password', 'You need to know it', 'unlock']]],
];
export async function toolsView() {
  return { el: h('main', { class: 'plain' }, h('header', { class: 'top' }, h('h1', { class: 'brand' }, 'Tools')), h('div', { class: 'groups' }, GROUPS.map(([name, list]) => h('section', {}, h('h2', {}, name), h('div', { class: 'rows' }, list.map(([i, t, n, to]) => row(i, t, n, () => (to[0] === '#' ? go(to) : fileTool(to)))))))), tabs('tools')) };
}
