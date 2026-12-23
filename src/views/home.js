// Home: shortcuts and what you worked on last.
import { h, icon, round, pickFiles } from '../ui.js';
import * as db from '../store.js';
import { onPage } from '../imaging.js';
import { go, tabs, urls, count, when, thumb, addFiles } from '../app.js';
import { fileTool } from './tools.js';

export const docCard = (d, p, link, props = {}) => h('a', { href: `#/doc/${d.id}`, class: 'card', 'data-id': d.id, ...props }, h('span', { class: `tile${d.pages.length > 1 ? ' pile' : ''}` }, thumb(p, link)), h('span', { class: 'about' }, h('strong', {}, d.title), h('small', {}, `${count(d.pages.length)}, ${when(d.updated)}`), d.tags.length ? h('small', { class: 'tags' }, d.tags.join(', ')) : ''));
export async function homeView() {
  const docs = (await db.allDocs()).slice(0, 8), u = urls(), firsts = await Promise.all(docs.map(d => d.pages[0] && db.getPage(d.pages[0])));
  const bring = accept => async () => { const f = await pickFiles(accept, true); if (f.length) { const id = await addFiles(f); if (id) go(`#/doc/${id}`); } };
  const quick = [['id', 'ID card', () => go('#/scan/id')], ['book', 'Book', () => go('#/scan/book')], ['qr', 'QR code', () => go('#/scan/qr')], ['photos', 'From photos', bring('image/*')], ['pdf', 'Import PDF', bring('application/pdf,.pdf')], ['text', 'Get text', () => fileTool('text')], ['sign', 'Sign', () => fileTool('sign')], ['grid', 'All tools', () => go('#/tools')]];
  const list = h('div', { class: 'cards' }), draw = () => list.replaceChildren(...docs.map((d, i) => docCard(d, firsts[i], u.link))); draw();
  const off = onPage(p => { const i = docs.findIndex(d => d.pages[0] === p.id); if (i >= 0) { firsts[i] = p; draw(); } });
  return { stop() { off(); u.free(); }, el: h('main', { class: 'plain' }, h('header', { class: 'top' }, h('h1', { class: 'brand' }, 'Flatbed'), round('search', 'Search', () => go('#/files/search'))),
    h('div', { class: 'quick' }, quick.map(([i, label, run]) => h('button', { type: 'button', onclick: run }, icon(i), h('span', {}, label)))),
    docs.length ? [h('div', { class: 'heading' }, h('h2', {}, 'Recent'), h('a', { href: '#/files' }, 'All files')), list] : h('div', { class: 'empty' }, h('div', { class: 'sheet-outline', 'aria-hidden': 'true' }), h('h2', {}, 'Scan your first page'), h('p', {}, 'Tap the yellow button. Flatbed finds the edges, straightens the page and cleans it up. Everything stays on this device.')),
    tabs('')) };
}
