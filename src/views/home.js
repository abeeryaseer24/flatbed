// Home: shortcuts and what you worked on last.
import { h, icon, round, pickFiles } from '../ui.js';
import * as db from '../store.js';
import { onPage } from '../imaging.js';
import { go, tabs, urls, count, when, thumb, addFiles, install } from '../app.js';
import { fileTool } from './tools.js';
import { backup } from './settings.js';
import { installed } from '../install.js';

const DAY = 864e5, later = (k, days) => localStorage.setItem(k, Date.now() + days * DAY), quiet = k => Number(localStorage.getItem(k)) > Date.now();
// One quiet notice at most: installing first, then a backup when there is something to lose.
function notice(docs) {
  const box = h('div', { class: 'notice' }), show = (i, title, note, label, run, key, days) => box.replaceChildren(icon(i), h('p', {}, h('strong', {}, title), h('small', {}, note)), h('span', {}, h('button', { type: 'button', class: 'second', onclick: () => { later(key, days); draw(); } }, 'Later'), h('button', { type: 'button', class: 'main', onclick: run }, label)));
  const draw = () => {
    const last = Number(localStorage.getItem('backed')), changed = docs.filter(d => d.updated > last), pages = changed.reduce((n, d) => n + d.pages.length, 0); box.hidden = false;
    if (!installed() && !quiet('later-install')) show('save', 'Install Flatbed', 'Its own icon, full screen, works offline', 'Install', install, 'later-install', 30);
    else if (pages >= 5 && Date.now() - last > 14 * DAY && !quiet('later-backup')) show('save', last ? 'Time for a new backup' : 'Your scans are only on this device', `${count(pages)} ${last ? 'changed since the last one' : 'would be lost with it'}`, 'Back up', backup, 'later-backup', 14);
    else box.hidden = true;
  };
  draw(); return { box, draw };
}

export const docCard = (d, p, link, props = {}) => h('a', { href: `#/doc/${d.id}`, class: 'card', 'data-id': d.id, ...props }, h('span', { class: `tile${d.pages.length > 1 ? ' pile' : ''}` }, thumb(p, link)), h('span', { class: 'about' }, h('strong', {}, d.title), h('small', {}, `${count(d.pages.length)}, ${when(d.updated)}`), d.tags.length ? h('small', { class: 'tags' }, d.tags.join(', ')) : ''));
export async function homeView() {
  const every = await db.allDocs(), docs = every.slice(0, 8), tip = notice(every), u = urls(), firsts = await Promise.all(docs.map(d => d.pages[0] && db.getPage(d.pages[0])));
  const bring = accept => async () => { const f = await pickFiles(accept, true); if (f.length) { const id = await addFiles(f); if (id) go(`#/doc/${id}`); } };
  const quick = [['id', 'ID card', () => go('#/scan/id')], ['book', 'Book', () => go('#/scan/book')], ['qr', 'QR code', () => go('#/scan/qr')], ['photos', 'From photos', bring('image/*')], ['pdf', 'Import PDF', bring('application/pdf,.pdf')], ['text', 'Get text', () => fileTool('text')], ['sign', 'Sign', () => fileTool('sign')], ['grid', 'All tools', () => go('#/tools')]];
  const list = h('div', { class: 'cards' }), draw = () => list.replaceChildren(...docs.map((d, i) => docCard(d, firsts[i], u.link))); draw();
  const off = onPage(p => { const i = docs.findIndex(d => d.pages[0] === p.id); if (i >= 0) { firsts[i] = p; draw(); } });
  addEventListener('installable', tip.draw);
  return { stop() { off(); u.free(); removeEventListener('installable', tip.draw); }, el: h('main', { class: 'plain' }, h('header', { class: 'top' }, h('h1', { class: 'brand' }, 'Flatbed'), round('search', 'Search', () => go('#/files/search'))),
    h('div', { class: 'quick' }, quick.map(([i, label, run]) => h('button', { type: 'button', onclick: run }, icon(i), h('span', {}, label)))), tip.box,
    docs.length ? [h('div', { class: 'heading' }, h('h2', {}, 'Recent'), h('a', { href: '#/files' }, 'All files')), list] : h('div', { class: 'empty' }, h('div', { class: 'sheet-outline', 'aria-hidden': 'true' }), h('h2', {}, 'Scan your first page'), h('p', {}, 'Tap the yellow button. Flatbed finds the edges, straightens the page and cleans it up. Everything stays on this device.')),
    tabs('')) };
}
