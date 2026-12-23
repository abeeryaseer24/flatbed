// Screens and routing.
import { h, icon, tool, round, toast, dialog, choice } from './ui.js';
import * as db from './store.js';
import { preparePhoto, develop, onPage } from './imaging.js';
import { cameraScreen } from './camera.js';
import { cropScreen } from './crop.js';
import { exportDialog } from './export.js';
import { readPages, LANGS } from './ocr.js';

const app = document.getElementById('app'), FILTERS = [['clean', 'Clean'], ['original', 'Original'], ['grey', 'Grey'], ['bw', 'B&W']];
let leave = () => {}, urls = [], turn = 0;
const link = blob => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
const go = (hash, swap) => { if (swap) { history.replaceState(null, '', hash); route(); } else location.hash = hash; };
const count = n => `${n} ${n === 1 ? 'page' : 'pages'}`;
const when = t => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }); };
const full = e => toast(e?.name === 'QuotaExceededError' ? 'This device is out of storage. Export and delete some documents.' : 'That did not work. Try again.');

async function route() {
  const mine = ++turn, [kind, id, sub, pageId, act] = location.hash.replace(/^#\/?/, '').split('/');
  let view;
  try {
    if (kind === 'scan') view = await scan(id);
    else if (kind === 'doc' && sub === 'page' && act === 'crop') view = await crop(id, pageId);
    else if (kind === 'doc' && sub === 'page') view = await page(id, pageId);
    else if (kind === 'doc') view = await doc(id);
    else view = await home();
  } catch (e) { console.error(e); if (kind) return go('#/', true); view = { el: h('main', { class: 'mat' }, h('div', { class: 'empty' }, h('h1', {}, 'Flatbed cannot store pages here'), h('p', {}, 'Your browser is blocking storage, which often happens in private windows. Open Flatbed in a normal window.'))) }; }
  if (mine !== turn) { view?.stop?.(); return; }
  if (!view) return go('#/', true);
  leave(); urls.splice(0, view.keep ? 0 : urls.length - (view.urls || 0)).forEach(URL.revokeObjectURL);
  document.querySelectorAll('dialog').forEach(d => d.close());
  leave = view.stop || (() => {}); app.replaceChildren(view.el); scrollTo(0, 0);
}
const tracked = async f => { const n = urls.length, v = await f(); if (v) v.urls = urls.length - n; return v; };

// Adds photos to a document, making one if needed. Returns the document id.
async function addPhotos(files, docId) {
  let id = docId, bad = 0;
  for (const f of files) {
    let p; try { p = await preparePhoto(f); } catch { bad++; continue; }
    try { if (!id) id = (await db.newDoc()).id; develop((await db.addPage(id, p)).id).catch(full); } catch (e) { full(e); break; }
  }
  if (bad) toast(bad === files.length ? 'Those files are not photos this browser can open.' : `${bad} of ${files.length} files could not be opened.`);
  return id;
}
function importer(docId) {
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => { const files = [...input.files]; input.value = ''; if (!files.length) return; toast('Adding photos'); const id = await addPhotos(files, docId); if (!id) return; if (docId) route(); else go(`#/doc/${id}`); } });
  return input;
}

const home = () => tracked(async () => {
  const docs = await db.allDocs(), input = importer(), grid = h('ul', { class: 'docs' });
  const firsts = await Promise.all(docs.map(d => (d.pages[0] ? db.getPage(d.pages[0]) : null)));
  const card = (d, p) => h('li', {}, h('a', { href: `#/doc/${d.id}` }, h('span', { class: d.pages.length > 1 ? 'paper pile' : 'paper' }, p?.thumb ? h('img', { src: link(p.thumb), alt: '' }) : h('span', { class: 'blank' })), h('strong', {}, d.title), h('small', {}, `${count(d.pages.length)}, ${when(d.updated)}`)));
  const show = list => grid.replaceChildren(...list.map(([d, p]) => card(d, p)));
  const all = docs.map((d, i) => [d, firsts[i]]); show(all);
  let texts = null;
  const search = docs.length > 5 && h('input', { type: 'search', class: 'search', placeholder: 'Search titles and text', 'aria-label': 'Search titles and text', oninput: async () => {
    const q = search.value.trim().toLowerCase();
    texts ||= Promise.all(docs.map(async d => (await db.getPages(d)).map(p => p.text?.text || '').join(' ').toLowerCase()));
    const t = await texts; if (q !== search.value.trim().toLowerCase()) return;
    const hits = all.filter(([d], i) => d.title.toLowerCase().includes(q) || t[i].includes(q)); show(hits); if (!hits.length) grid.replaceChildren(h('li', { class: 'none' }, 'Nothing matches.'));
  } });
  const off = onPage(p => { const i = all.findIndex(([d]) => d.pages[0] === p.id); if (i >= 0) { all[i][1] = p; show(all); } });
  return { stop: off, el: h('main', { class: 'mat home' }, h('header', { class: 'bar' }, h('h1', { class: 'brand' }, 'Flatbed'), h('span', { class: 'gap' }), search || ''),
    docs.length ? grid : h('div', { class: 'empty' }, h('div', { class: 'sheet-outline', 'aria-hidden': 'true' }), h('h2', {}, 'Lay a page flat and scan it'), h('p', {}, 'Flatbed finds the edges, straightens the page and cleans it up. Scans stay on this device.')),
    h('footer', { class: 'shoot' }, tool('photos', 'Photos', () => input.click()), h('button', { type: 'button', class: 'shutter', 'aria-label': 'Scan a new document', onclick: () => go('#/scan') }, icon('camera')), h('span', { class: 'tool', 'aria-hidden': 'true' })), input) };
});

async function scan(docId) {
  let id = docId; const start = id ? await db.getDoc(id) : null; if (id && !start) return null;
  const seen = [], cam = cameraScreen({ count: start ? start.pages.length : 0,
    onshot: async blob => { const p = await preparePhoto(blob); if (!id) id = (await db.newDoc()).id; const saved = await db.addPage(id, p); develop(saved.id).catch(full); const url = URL.createObjectURL(p.photo); seen.push(url); return { url, count: (await db.getDoc(id)).pages.length }; },
    onfiles: async files => { toast('Adding photos'); id = await addPhotos(files, id); if (id) go(`#/doc/${id}`, true); },
    ondone: () => go(id ? `#/doc/${id}` : '#/', true) });
  return { el: cam.el, stop() { cam.stop(); seen.forEach(URL.revokeObjectURL); } };
}

const doc = id => tracked(async () => {
  const d = await db.getDoc(id); if (!d) return null;
  const pages = await db.getPages(d), input = importer(id), cells = new Map();
  pages.filter(p => !p.out || p.stale).forEach(p => develop(p.id).catch(full));
  const face = p => (p.thumb ? h('img', { src: link(p.thumb), alt: '', style: `aspect-ratio:${p.ow}/${p.oh}` }) : h('span', { class: 'blank' }, 'Straightening'));
  const title = h('input', { class: 'title', value: d.title, 'aria-label': 'Document name', enterKeyHint: 'done', onkeydown: e => { if (e.key === 'Enter') title.blur(); }, onchange: () => { title.value = title.value.trim() || d.title; d.title = title.value; db.editDoc(id, { title: title.value }); } });
  const grid = h('ol', { class: 'pages' }, pages.map((p, i) => { const paper = h('span', { class: 'paper' }, face(p)); cells.set(p.id, paper); return h('li', {}, h('a', { href: `#/doc/${id}/page/${p.id}`, 'aria-label': `Page ${i + 1}` }, paper), h('small', {}, i + 1)); }));
  const off = onPage(p => cells.get(p.id)?.replaceChildren(face(p)));
  const remove = async () => { const undo = await db.removeDoc(id); go('#/', true); toast('Document deleted', 'Undo', async () => { await undo(); route(); }); };
  return { stop: off, el: h('main', { class: 'mat' }, h('header', { class: 'bar' }, round('back', 'All documents', () => go('#/')), title, round('bin', 'Delete document', remove)),
    pages.length ? grid : h('div', { class: 'empty' }, h('h2', {}, 'No pages left'), h('p', {}, 'Add a page, or delete this document.')),
    h('footer', { class: 'tools' }, tool('camera', 'Add page', () => go(`#/scan/${id}`)), tool('photos', 'Add photos', () => input.click()), tool('text', 'Read text', () => textDialog(d, pages.map(p => p.id)), { disabled: !pages.length }), tool('share', 'Export', async () => exportDialog(await db.getDoc(id)), { disabled: !pages.length, class: 'tool lead' })), input) };
});

const page = (docId, pageId) => tracked(async () => {
  const d = await db.getDoc(docId), p = await db.getPage(pageId); if (!d || !p) return d ? (go(`#/doc/${docId}`, true), new Promise(() => {})) : null;
  const at = d.pages.indexOf(pageId), to = n => { if (d.pages[n]) go(`#/doc/${docId}/page/${d.pages[n]}`, true); };
  const sheet = h('div', { class: 'paper big' }), busy = on => sheet.classList.toggle('busy', on);
  const show = q => { sheet.replaceChildren(q.out ? h('img', { src: link(q.out), alt: `Page ${at + 1}`, style: `--w:${q.ow};--h:${q.oh}` }) : h('span', { class: 'blank' }, 'Straightening')); busy(false); };
  show(p); if (!p.out || p.stale) { busy(true); develop(pageId).catch(full); }
  const off = onPage(q => { if (q.id === pageId) show(q); });
  const change = async edit => { busy(true); try { await db.editPage(pageId, q => ({ ...edit(q), stale: true })); await develop(pageId); db.editDoc(docId, {}); } catch (e) { busy(false); full(e); } };
  const shift = async by => { await db.editDoc(docId, x => { const l = x.pages.filter(i => i !== pageId); l.splice(at + by, 0, pageId); return { pages: l }; }); route(); };
  const remove = async () => { const undo = await db.removePage(docId, pageId), next = d.pages[at + 1] || d.pages[at - 1]; go(next ? `#/doc/${docId}/page/${next}` : `#/doc/${docId}`, true); toast('Page deleted', 'Undo', async () => { await undo(); go(`#/doc/${docId}/page/${pageId}`, true); }); };
  const stage = h('div', { class: 'stage' }, sheet); let sx = null, sy = 0;
  stage.addEventListener('pointerdown', e => { sx = e.isPrimary && !(visualViewport?.scale > 1.05) ? e.clientX : null; sy = e.clientY; });
  stage.addEventListener('pointerup', e => { if (sx == null) return; const dx = e.clientX - sx; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.clientY - sy)) to(at + (dx < 0 ? 1 : -1)); sx = null; });
  stage.addEventListener('dragstart', e => e.preventDefault());
  const keys = e => { if (e.target.matches('input,textarea') || document.querySelector('dialog')) return; if (e.key === 'ArrowLeft') to(at - 1); if (e.key === 'ArrowRight') to(at + 1); }; addEventListener('keydown', keys);
  return { stop() { off(); removeEventListener('keydown', keys); }, el: h('main', { class: 'mat single' },
    h('header', { class: 'bar' }, round('back', 'All pages', () => go(`#/doc/${docId}`)), h('span', { class: 'gap' }), round('next', 'Previous page', () => to(at - 1), { disabled: at === 0, class: 'round flip' }), h('h1', {}, `${at + 1} of ${d.pages.length}`), round('next', 'Next page', () => to(at + 1), { disabled: at === d.pages.length - 1 }), h('span', { class: 'gap' }), round('bin', 'Delete page', remove)),
    stage, h('footer', { class: 'edit' }, choice('Look', FILTERS, p.filter, v => change(() => ({ filter: v }))),
      h('div', { class: 'tools' }, tool('crop', 'Crop', () => go(`#/doc/${docId}/page/${pageId}/crop`)), tool('rotate', 'Rotate', () => change(q => ({ rot: (q.rot + 90) % 360, text: null }))), tool('text', 'Text', () => textDialog(d, [pageId])),
        tool('earlier', 'Move up', () => shift(-1), { disabled: at === 0 }), tool('later', 'Move down', () => shift(1), { disabled: at === d.pages.length - 1 })))) };
});

async function crop(docId, pageId) {
  const p = await db.getPage(pageId); if (!p) return null;
  const back = () => go(`#/doc/${docId}/page/${pageId}`, true);
  return cropScreen({ page: p, oncancel: back, onsave: async quad => { await db.editPage(pageId, { quad, text: null, stale: true }); db.editDoc(docId, {}); back(); } });
}

async function textDialog(d, ids) {
  let lang = localStorage.getItem('lang') || 'eng', stop = false, running = false;
  const body = h('div', { class: 'texts' }), bar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Reading' }), note = h('p', { class: 'note', role: 'status' });
  const load = async () => (await Promise.all(ids.map(db.getPage))).filter(Boolean);
  async function fill() {
    const pages = await load(), some = pages.some(p => p.text);
    body.replaceChildren(...pages.filter(p => p.text).map(p => h('label', {}, ids.length > 1 ? h('span', {}, `Page ${d.pages.indexOf(p.id) + 1}`) : '', h('textarea', { value: p.text.text, rows: Math.min(14, Math.max(3, p.text.text.split('\n').length)), placeholder: 'No text was found on this page.', 'aria-label': `Text of page ${d.pages.indexOf(p.id) + 1}`, onchange: e => db.editPage(p.id, q => ({ text: { ...q.text, text: e.target.value } })) }))));
    copy.hidden = !some; read.textContent = some ? 'Read again' : 'Read text'; read.className = some ? 'second' : 'main';
    if (!running) note.textContent = some ? 'Check it against the page. Changes you make here are kept.' : 'Pages are read on this device. The first time, about 8 MB is downloaded, and after that it works offline.';
  }
  const read = h('button', { type: 'button', class: 'main', onclick: async () => {
    running = true; read.disabled = true; bar.hidden = false;
    try {
      for (const p of await load()) if (!p.out || p.stale) await develop(p.id);
      await readPages(ids, lang, (i, n, f) => { bar.value = (i + f) / n; note.textContent = f || i ? `Reading page ${i + 1} of ${n}` : 'Getting ready'; }, () => stop);
    } catch (e) { console.error(e); running = false; await fill(); note.textContent = navigator.onLine ? 'The text could not be read. Try again.' : 'Connect to the internet once so the reader can be downloaded.'; bar.hidden = true; read.disabled = false; return; }
    running = false; bar.hidden = true; read.disabled = false; fill();
  } }, 'Read text');
  const copy = h('button', { type: 'button', class: 'main', hidden: true, onclick: async () => { const t = [...body.querySelectorAll('textarea')].map(x => x.value).join('\n\n'); try { await navigator.clipboard.writeText(t); toast('Text copied'); dlg.close(); } catch { body.querySelector('textarea').select(); note.textContent = 'Copying is blocked here. The text is selected, so copy it by hand.'; } } }, 'Copy text');
  const dlg = dialog('Text', choice('Language', LANGS, lang, v => { lang = v; localStorage.setItem('lang', v); }), body, bar, note, h('footer', {}, read, copy));
  dlg.addEventListener('close', () => { stop = true; }); fill();
}

addEventListener('hashchange', route);
route();
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search === '?sw')) navigator.serviceWorker.register('sw.js');
