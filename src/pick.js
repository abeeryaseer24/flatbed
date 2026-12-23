// Dialogs that choose a document, a folder or tags.
import { h, dialog, row, icon, askText, toast } from './ui.js';
import * as db from './store.js';
import { thumb, urls, count, when } from './app.js';

export const pickDoc = (title, { not = [], create } = {}) => new Promise(async done => {
  let out = null; const u = urls(), docs = (await db.allDocs()).filter(d => !not.includes(d.id) && (d.pages.length || create));
  const firsts = await Promise.all(docs.map(d => d.pages[0] && db.getPage(d.pages[0]))), take = v => { out = v; d.close(); };
  const d = dialog(title, h('div', { class: 'rows' }, create ? row('plus', create, '', async () => take((await db.newDoc()).id)) : '',
    docs.map((x, i) => h('button', { type: 'button', class: 'row', onclick: () => take(x.id) }, h('span', { class: 'mini' }, thumb(firsts[i], u.link)), h('span', { class: 'grow' }, h('strong', {}, x.title), h('small', {}, `${count(x.pages.length)}, ${when(x.updated)}`)))),
    docs.length || create ? '' : h('p', { class: 'note' }, 'There are no documents yet. Scan or import one first.')));
  d.addEventListener('close', () => { u.free(); done(out); });
});
// Folders as [folder, depth], parents before children.
export function tree(folders, parent = null, depth = 0) { return folders.filter(f => (f.parent || null) === parent).flatMap(f => [[f, depth], ...tree(folders, f.id, depth + 1)]); }
export const newFolderHere = async parent => { const n = await askText('New folder', { label: 'Folder name', ok: 'Create', props: { maxLength: 60 } }); return n ? db.newFolder(n, parent) : null; };
// Resolves to a folder id, null for the top level, or undefined when closed.
export const pickFolder = (title = 'Move to') => new Promise(async done => {
  let out; const list = tree(await db.allFolders()), take = v => { out = v; d.close(); };
  const d = dialog(title, h('div', { class: 'rows' }, row('home', 'Files', 'Not in a folder', () => take(null)), list.map(([f, n]) => { const r = row('folder', f.name, '', () => take(f.id)); r.style.paddingLeft = `${n * 22}px`; return r; }),
    row('plus', 'New folder', '', async () => { out = null; const f = await newFolderHere(null); if (f) take(f.id); })));
  d.addEventListener('close', () => done(out));
});
export async function editTags(ids) {
  const docs = await db.allDocs(), mine = docs.filter(d => ids.includes(d.id)), known = [...new Set(docs.flatMap(d => d.tags))].sort((a, b) => a.localeCompare(b));
  const has = t => mine.every(d => d.tags.includes(t)), set = async (t, on) => { for (const d of mine) { d.tags = d.tags.filter(x => x !== t); if (on) d.tags.push(t); await db.fileDoc(d.id, { tags: d.tags }); } };
  return new Promise(done => {
    const box = h('div', { class: 'rows' }), line = t => h('label', { class: 'row' }, h('span', { class: 'grow' }, h('strong', {}, t)), h('input', { type: 'checkbox', class: 'tick', checked: has(t), onchange: e => set(t, e.target.checked) }));
    const input = h('input', { class: 'field', placeholder: 'New tag', 'aria-label': 'New tag', maxLength: 30, enterKeyHint: 'done', onkeydown: e => { if (e.key === 'Enter') add(); } });
    const add = async () => { const t = input.value.trim(); if (!t) return; input.value = ''; if (known.includes(t)) { toast('That tag is already there.'); return; } known.push(t); await set(t, true); box.append(line(t)); };
    box.append(...known.map(line));
    const d = dialog('Tags', h('div', { class: 'inline' }, input, h('button', { type: 'button', class: 'second', onclick: add }, icon('plus'))), box, h('footer', {}, h('button', { type: 'button', class: 'main', onclick: () => d.close() }, 'Done')));
    d.addEventListener('close', done);
  });
}
