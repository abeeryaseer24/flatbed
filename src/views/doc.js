// One document: its pages, and selecting, reordering, moving or exporting them.
import { h, icon, round, tool, toast, menu, askText, confirmed, pickFiles } from '../ui.js';
import * as db from '../store.js';
import { develop, onPage } from '../imaging.js';
import { go, nav, urls, count, failed, addFiles } from '../app.js';
import { pickDoc, pickFolder, editTags } from '../pick.js';
import { exportDialog } from '../export.js';
import { printPages } from '../print.js';
import { textDialog } from '../text.js';

export async function docView(id) {
  const d = await db.getDoc(id); if (!d || d.trashed) return null;
  const pages = await db.getPages(d), u = urls(), cells = new Map(); let picked = null;
  pages.filter(p => !p.out || p.stale).forEach(p => develop(p.id).catch(failed));
  const face = p => (p.thumb ? h('img', { src: u.link(p.thumb), alt: '', style: `aspect-ratio:${p.ow}/${p.oh}` }) : h('span', { class: 'blank' }, 'Straightening'));
  const title = h('input', { class: 'title', value: d.title, 'aria-label': 'Document name', enterKeyHint: 'done', onkeydown: e => { if (e.key === 'Enter') title.blur(); }, onchange: () => { title.value = title.value.trim() || d.title; d.title = title.value; db.editDoc(id, { title: title.value }); } });
  const head = h('header', { class: 'bar' }), foot = h('div', { class: 'dock' }), grid = h('ol', { class: 'pages' });
  const renumber = () => grid.querySelectorAll('small').forEach((s, i) => { s.textContent = i + 1; });
  const order = async () => { d.pages = [...grid.children].map(li => li.dataset.id); renumber(); await db.editDoc(id, { pages: d.pages }); };
  function grip(li) { // the dragged page stays in the document tree; its neighbours step around it
    const g = h('button', { type: 'button', class: 'grab', 'aria-label': 'Move page. Drag, or use the arrow keys.' }, icon('list')); let on = false;
    const place = to => { const all = [...grid.children], from = all.indexOf(li); if (to === from || to < 0 || to >= all.length) return false; if (to > from) all.slice(from + 1, to + 1).forEach(x => grid.insertBefore(x, li)); else { let ref = li.nextSibling; all.slice(to, from).forEach(x => grid.insertBefore(x, ref)); } renumber(); return true; };
    g.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); g.setPointerCapture(e.pointerId); on = true; li.classList.add('moving'); });
    g.addEventListener('pointermove', e => { if (!on) return; const over = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest?.('.pages > li')).find(x => x && x !== li); if (over) place([...grid.children].indexOf(over)); if (e.clientY < 110) scrollBy(0, -12); else if (e.clientY > innerHeight - 130) scrollBy(0, 12); });
    const end = () => { if (on) { on = false; li.classList.remove('moving'); order().catch(failed); } }; g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    g.addEventListener('keydown', e => { const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (by) { e.preventDefault(); if (place([...grid.children].indexOf(li) + by)) order(); g.focus(); } });
    return g;
  }
  grid.append(...pages.map((p, i) => { const paper = h('span', { class: 'paper' }, face(p)), li = h('li', { 'data-id': p.id }, h('a', { href: `#/doc/${id}/page/${p.id}`, 'aria-label': `Page ${i + 1}` }, paper), h('small', {}, i + 1)); li.append(grip(li)); cells.set(p.id, paper); return li; }));
  grid.addEventListener('click', e => { const li = e.target.closest('li'); if (!picked || !li || e.target.closest('.grab')) return; e.preventDefault(); const k = li.dataset.id; if (picked.has(k)) picked.delete(k); else picked.add(k); mark(); });
  const act = (i, label, run, props) => tool(i, label, () => Promise.resolve(run()).catch(failed), props);
  const chosen = () => [...grid.children].map(li => li.dataset.id).filter(i => picked.has(i));
  function mark() { grid.classList.toggle('picking', !!picked); [...grid.children].forEach(li => { const a = li.firstChild; if (picked) { a.setAttribute('role', 'checkbox'); a.setAttribute('aria-checked', String(picked.has(li.dataset.id))); } else { a.removeAttribute('role'); a.removeAttribute('aria-checked'); } }); bars(); }
  const start = () => { picked = new Set(); mark(); };
  async function send(copy) {
    const ids = chosen(), to = await pickDoc(copy ? 'Copy to' : 'Move to', { not: [id], create: 'New document' }); if (!to) return;
    await db.sendPages(id, ids, to, copy); if (copy) { picked = null; mark(); } else nav.reload(); toast(`${count(ids.length)} ${copy ? 'copied' : 'moved'}`, 'Open', () => go(`#/doc/${to}`));
  }
  function bars() {
    if (picked) {
      const n = picked.size, off = { disabled: !n };
      head.replaceChildren(round('close', 'Stop selecting', () => { picked = null; mark(); }), h('h1', {}, n ? `${n} selected` : 'Select or drag pages'), h('span', { class: 'gap' }), h('button', { type: 'button', class: 'link', onclick: () => { if (n === grid.children.length) picked.clear(); else [...grid.children].forEach(li => picked.add(li.dataset.id)); mark(); } }, 'All'));
      foot.replaceChildren(h('footer', { class: 'tools' }, act('share', 'Export', () => exportDialog(d, { ids: chosen() }), off), act('move', 'Move', () => send(false), off), act('copy', 'Copy', () => send(true), off), act('rotate', 'Rotate', () => rotate(chosen()), off),
        act('bin', 'Delete', async () => { const ids = chosen(), undo = await db.removePages(id, ids); nav.reload(); toast(`${count(ids.length)} deleted`, 'Undo', async () => { await undo(); nav.reload(); }); }, off)));
    } else {
      head.replaceChildren(round('back', 'Back', () => (history.length > 1 ? history.back() : go('#/files'))), title, round('more', 'More', options));
      foot.replaceChildren(h('footer', { class: 'tools' }, act('camera', 'Add page', () => go(`#/scan/doc/${id}`)), act('photos', 'Import', async () => { const f = await pickFiles('image/*,application/pdf', true); if (f.length) { await addFiles(f, id); nav.reload(); } }), act('text', 'Text', () => textDialog(d, d.pages), { disabled: !pages.length }), act('check', 'Select', start, { disabled: !pages.length }), act('share', 'Export', () => exportDialog(d), { disabled: !pages.length, class: 'tool lead' })));
    }
  }
  async function rotate(ids) { const { turnMarks } = await import('../marks.js'); for (const i of ids) { await db.editPage(i, p => ({ rot: (p.rot + 90) % 360, marks: turnMarks(p.marks, p.ow || 1, p.oh || 1), text: null, stale: true })); await develop(i); } db.editDoc(id, {}); }
  const options = () => menu(d.title, [
    ['check', 'Select and reorder pages', start], ['tag', 'Tags', async () => { await editTags([id]); d.tags = (await db.getDoc(id)).tags; }, d.tags.join(', ')], ['move', 'Move to a folder', async () => { const to = await pickFolder(); if (to !== undefined) { await db.fileDoc(id, { folder: to }); toast('Moved'); } }],
    ['copy', 'Duplicate', async () => { const c = await db.copyDoc(id); go(`#/doc/${c.id}`, true); toast('This is the copy'); }], ['merge', 'Add another document', async () => { const from = await pickDoc('Add pages from', { not: [id] }); if (from) { await db.sendPages(from, (await db.getDoc(from)).pages, id, true); nav.reload(); toast('Pages added'); } }],
    pages.length ? ['print', 'Print', () => printPages(d).catch(failed)] : null, ['lock', 'Export with a password', () => exportDialog(d, { focus: 'password' })],
    ['bin', 'Move to the bin', async () => { const undo = await db.trashDocs([id]); go('#/files', true); toast('Moved to the bin', 'Undo', async () => { await undo(); nav.reload(); }); }]]);
  const off = onPage(p => cells.get(p.id)?.replaceChildren(face(p)));
  bars();
  return { stop() { off(); u.free(); }, el: h('main', { class: 'mat' }, head, pages.length ? grid : h('div', { class: 'empty' }, h('h2', {}, 'No pages'), h('p', {}, 'Scan a page or import a photo or PDF.')), foot) };
}
