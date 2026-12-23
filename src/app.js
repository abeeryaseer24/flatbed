// What the pages share: moving between them, adding photos and PDFs, small text helpers.
import { h, icon, toast, askText, dialog } from './ui.js';
import { prompt, steps } from './install.js';
import * as db from './store.js';
import { preparePhoto, develop, flatPage } from './imaging.js';
import { openPdf, drawPage } from './pdfkit.js';

export const nav = { go: () => {}, reload: () => {} };
export const go = (hash, swap) => nav.go(hash, swap);
export const count = (n, one = 'page', many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const when = t => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }); };
export const failed = e => { console.warn(e); toast(e?.name === 'QuotaExceededError' ? 'This device is out of storage. Export and delete some documents.' : 'That did not work. Try again.'); };

// Object URLs made for a page are released when the page is left.
export function urls() { const made = []; return { link: b => { const u = URL.createObjectURL(b); made.push(u); return u; }, free: () => made.splice(0).forEach(URL.revokeObjectURL) }; }

const TABS = [['', 'home', 'Home'], ['files', 'folder', 'Files'], null, ['tools', 'grid', 'Tools'], ['settings', 'gear', 'Settings']];
export const tabs = now => h('nav', { class: 'tabs', 'aria-label': 'Main' }, TABS.map(t => (t ? h('a', { href: `#/${t[0]}`, class: 'tab', 'aria-current': t[0] === now ? 'page' : null }, icon(t[1]), h('span', {}, t[2])) : h('button', { type: 'button', class: 'shutter', 'aria-label': 'Scan a new document', onclick: () => go('#/scan/doc') }, icon('camera')))));

export async function install() {
  if (await prompt() !== null) return;
  dialog('Install Flatbed', h('ol', { class: 'steps' }, steps('Flatbed').map(s => h('li', {}, s))), h('p', { class: 'say' }, 'It then opens full screen from its own icon and works offline. Scans you already made in this browser may not appear in the installed app on an iPhone or iPad, so back them up first.'));
}
// Adds photos to a document, making one if needed. Resolves to the document id.
export async function addPhotos(files, docId, folder) {
  let id = docId, bad = 0;
  for (const f of files) {
    let p; try { p = await preparePhoto(f); } catch { bad++; continue; }
    try { if (!id) id = (await db.newDoc(null, folder)).id; develop((await db.addPage(id, p)).id).catch(failed); } catch (e) { failed(e); break; }
  }
  if (bad) toast(bad === files.length ? 'Those files are not photos this browser can open.' : `${bad} of ${files.length} files could not be opened.`);
  return id;
}
export async function addPdf(file, docId, folder, progress = (i, n) => toast(`Adding page ${i} of ${n}`)) {
  let pdf;
  try { pdf = await openPdf(new Uint8Array(await file.arrayBuffer()), wrong => askText('Password needed', { type: 'password', label: 'PDF password', ok: 'Open', note: wrong ? 'That password is not right.' : `${file.name} is locked.` })); } catch (e) { console.warn(e); toast(`${file.name} could not be opened as a PDF.`); return docId; }
  if (!pdf) return docId;
  const id = docId || (await db.newDoc(file.name.replace(/\.pdf$/i, ''), folder)).id;
  try { for (let i = 1; i <= pdf.numPages; i++) { progress(i, pdf.numPages); const d = await drawPage(pdf, i); await db.addPage(id, { ...await flatPage(d.canvas), text: d.text ? { lang: 'pdf', text: d.text, words: d.words } : null }); d.canvas.width = 0; } } catch (e) { failed(e); } finally { pdf.destroy(); }
  return id;
}
export async function addFiles(files, docId, folder) {
  const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name), photos = files.filter(f => !isPdf(f)); let id = docId;
  if (photos.length) { toast(photos.length > 1 ? `Adding ${photos.length} photos` : 'Adding photo'); id = await addPhotos(photos, id, folder); }
  for (const f of files.filter(isPdf)) { toast(`Opening ${f.name}`); const got = await addPdf(f, photos.length || docId ? id : null, folder); id = got || id; }
  if (id) toast('Added'); return id;
}

export const thumb = (p, link) => (p?.thumb ? h('img', { src: link(p.thumb), alt: '', loading: 'lazy' }) : h('span', { class: 'blank' }));
