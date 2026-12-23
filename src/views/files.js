// Files: folders, tags, search, sorting and working on several documents at once.
import { h, icon, round, tool, toast, menu, choice, dialog, askText, confirmed } from '../ui.js';
import * as db from '../store.js';
import { onPage } from '../imaging.js';
import { go, nav, tabs, urls, count, when, failed } from '../app.js';
import { docCard } from './home.js';
import { pickFolder, newFolderHere, editTags } from '../pick.js';
import { exportDialog } from '../export.js';

const SORTS = [['updated', 'Last changed'], ['created', 'Date added'], ['title', 'Name'], ['pages', 'Page count']];
const BY = { updated: (a, b) => b.updated - a.updated, created: (a, b) => b.created - a.created, title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }), pages: (a, b) => b.pages.length - a.pages.length };

export async function filesView(where) {
  const searching = where === 'search', folder = searching ? null : where || null, folders = await db.allFolders(), here = folders.find(f => f.id === folder); if (folder && !here) return null;
  const u = urls(), docs = await db.allDocs(), firsts = new Map(await Promise.all(docs.map(async d => [d.id, d.pages[0] && await db.getPage(d.pages[0])])));
  let sort = localStorage.getItem('sort') || 'updated', view = localStorage.getItem('view') || 'grid', tag = null, picked = null, texts = null, q = '';
  const chips = h('div', { class: 'chips' }), body = h('div', {}), head = h('header', { class: 'top' }), foot = h('div', {});
  const size = id => { const f = docs.filter(d => d.folder === id).length, s = folders.filter(x => x.parent === id).length; return [s && count(s, 'folder'), f && count(f, 'document')].filter(Boolean).join(', ') || 'Empty'; };

  async function hits() {
    let list = docs;
    if (q) { texts ||= new Map(await Promise.all(docs.map(async d => [d.id, (await db.getPages(d)).map(p => p.text?.text || '').join(' ').toLowerCase()]))); list = list.filter(d => d.title.toLowerCase().includes(q) || d.tags.some(t => t.toLowerCase().includes(q)) || texts.get(d.id).includes(q)); } else if (searching) list = []; else if (!tag) list = list.filter(d => (d.folder || null) === folder);
    if (tag) list = list.filter(d => d.tags.includes(tag));
    return [...list].sort(BY[sort]);
  }
  async function draw() {
    const mine = q, list = await hits(); if (mine !== q) return;
    const known = [...new Set(docs.flatMap(d => d.tags))].sort((a, b) => a.localeCompare(b));
    chips.hidden = !known.length || searching; chips.replaceChildren(...known.map(t => h('button', { type: 'button', 'aria-pressed': String(t === tag), onclick: () => { tag = t === tag ? null : t; draw(); } }, t)));
    const subs = searching || tag ? [] : folders.filter(f => (f.parent || null) === folder), cards = h('div', { class: view === 'list' ? 'cards rowwise' : 'cards' }, list.map(d => {
      const c = docCard(d, firsts.get(d.id), u.link); if (picked) { c.classList.add('pickable'); c.setAttribute('role', 'checkbox'); c.setAttribute('aria-checked', String(picked.has(d.id))); }
      return c;
    }));
    body.replaceChildren(subs.length ? h('div', { class: 'folders' }, subs.map(f => h('a', { href: `#/files/${f.id}`, class: 'folder' }, icon('folder'), h('span', { class: 'grow' }, h('strong', {}, f.name), h('small', {}, size(f.id)))))) : '', cards,
      list.length || subs.length ? '' : h('div', { class: 'empty small' }, h('p', {}, q ? 'Nothing matches.' : searching ? 'Search names, tags and the text read from your pages.' : tag ? 'No documents have this tag.' : 'Nothing here yet. Scan something, or move documents in.')));
    top();
  }
  const options = () => { const d = dialog('View', choice('Sort by', SORTS, sort, v => { sort = v; localStorage.setItem('sort', v); draw(); }), choice('Show as', [['grid', 'Grid'], ['list', 'List']], view, v => { view = v; localStorage.setItem('view', v); draw(); })); d.querySelector('.choice').classList.add('wrap'); };
  const more = () => menu(here ? here.name : 'Files', [
    ['folder', 'New folder', async () => { if (await newFolderHere(folder)) nav.reload(); }], docs.length && ['check', 'Select documents', () => select()], ['sort', 'Sort and view', options],
    here && ['pen', 'Rename folder', async () => { const n = await askText('Rename folder', { value: here.name, label: 'Folder name' }); if (n) { await db.editFolder(here.id, { name: n }); nav.reload(); } }],
    here && ['bin', 'Delete folder', async () => { if (await confirmed('Delete this folder?', 'The documents inside are kept and move up one level.', 'Delete folder')) { await db.removeFolder(here.id); go(here.parent ? `#/files/${here.parent}` : '#/files', true); } }],
    ['trash', 'Bin', () => go('#/bin')]]);
  function select(first) { picked = new Set(first ? [first] : []); draw(); }
  const done = () => { picked = null; draw(); };
  function top() {
    if (picked) {
      const ids = [...picked], none = !ids.length;
      head.replaceChildren(round('close', 'Stop selecting', done), h('h1', {}, none ? 'Select documents' : `${ids.length} selected`), h('button', { type: 'button', class: 'link', onclick: async () => { const l = await hits(); if (picked.size === l.length) picked.clear(); else l.forEach(d => picked.add(d.id)); draw(); } }, 'All'));
      const act = (i, label, run, off = none) => tool(i, label, () => run().catch(failed), { disabled: off });
      foot.replaceChildren(h('div', { class: 'tools dock' }, act('merge', 'Merge', async () => { const t = await askText('Merge documents', { label: 'Name', value: docs.find(d => d.id === ids[0]).title, ok: 'Merge', note: 'A new document is made. The originals stay.' }); if (t) go(`#/doc/${(await db.mergeDocs(ids, t)).id}`); }, ids.length < 2),
        act('move', 'Move', async () => { const to = await pickFolder(); if (to !== undefined) { for (const i of ids) await db.fileDoc(i, { folder: to }); toast('Moved'); nav.reload(); } }), act('tag', 'Tag', async () => { await editTags(ids); nav.reload(); }),
        act('share', 'Export', async () => exportDialog(await db.getDoc(ids[0])), ids.length !== 1), act('bin', 'Delete', async () => { const undo = await db.trashDocs(ids); nav.reload(); toast(`${count(ids.length, 'document')} moved to the bin`, 'Undo', async () => { await undo(); nav.reload(); }); })));
      return;
    }
    foot.replaceChildren(tabs('files'));
    if (searching) { if (!head.querySelector('input')) { const i = h('input', { type: 'search', class: 'field', placeholder: 'Search names, tags and text', 'aria-label': 'Search', oninput: () => { q = i.value.trim().toLowerCase(); draw(); } }); head.replaceChildren(round('back', 'Back', () => history.back()), i); requestAnimationFrame(() => i.focus()); } return; }
    head.replaceChildren(here ? round('back', 'Up one level', () => go(here.parent ? `#/files/${here.parent}` : '#/files')) : '', h('h1', { class: here ? '' : 'brand' }, here ? here.name : 'Files'), round('search', 'Search', () => go('#/files/search')), round('more', 'More', more));
  }
  let timer = 0, held = false;
  body.addEventListener('pointerdown', e => { const c = e.target.closest('.card'); held = false; clearTimeout(timer); if (c && !picked) timer = setTimeout(() => { held = true; navigator.vibrate?.(10); select(c.dataset.id); }, 480); });
  for (const n of ['pointerup', 'pointercancel', 'pointermove']) body.addEventListener(n, e => { if (n !== 'pointermove' || Math.hypot(e.movementX, e.movementY) > 6) clearTimeout(timer); });
  body.addEventListener('contextmenu', e => { if (e.target.closest('.card')) e.preventDefault(); });
  body.addEventListener('click', e => { const c = e.target.closest('.card'); if (!c || !picked) return; e.preventDefault(); if (held) { held = false; return; } const id = c.dataset.id; if (picked.has(id)) picked.delete(id); else picked.add(id); c.setAttribute('aria-checked', String(picked.has(id))); top(); });
  const off = onPage(p => { const d = docs.find(x => x.pages[0] === p.id); if (d) { firsts.set(d.id, p); draw(); } });
  await draw();
  return { stop() { off(); u.free(); clearTimeout(timer); }, el: h('main', { class: 'plain' }, head, chips, body, foot) };
}

export async function binView() {
  const docs = await db.trashedDocs(), u = urls(), firsts = await Promise.all(docs.map(d => d.pages[0] && db.getPage(d.pages[0])));
  const open = d => menu(d.title, [['undo', 'Restore', async () => { await db.fileDoc(d.id, { trashed: 0 }); nav.reload(); toast('Restored'); }], ['bin', 'Delete for good', async () => { if (await confirmed('Delete for good?', `“${d.title}” cannot be brought back.`, 'Delete')) { await db.purge([d.id]); nav.reload(); } }]]);
  return { stop: u.free, el: h('main', { class: 'plain' }, h('header', { class: 'top' }, round('back', 'Files', () => go('#/files')), h('h1', {}, 'Bin'), docs.length ? h('button', { type: 'button', class: 'link', onclick: async () => { if (await confirmed('Empty the bin?', `${count(docs.length, 'document')} will be deleted for good.`, 'Empty bin')) { await db.purge(docs.map(d => d.id)); nav.reload(); } } }, 'Empty') : ''),
    h('p', { class: 'lead' }, 'Documents stay here for 30 days.'), docs.length ? h('div', { class: 'cards' }, docs.map((d, i) => docCard(d, firsts[i], u.link, { href: null, role: 'button', tabIndex: 0, onclick: e => { e.preventDefault(); open(d); }, onkeydown: e => { if (e.key === 'Enter') open(d); } }))) : h('div', { class: 'empty small' }, h('p', {}, 'The bin is empty.'))) };
}
