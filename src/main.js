// Starts Flatbed and shows the page named in the address.
import { h, toast } from './ui.js';
import { sweep } from './store.js';
import { nav, go, addFiles } from './app.js';
import { gate } from './lock.js';
import { homeView } from './views/home.js';
import { filesView, binView } from './views/files.js';
import { toolsView } from './views/tools.js';
import { settingsView } from './views/settings.js';
import { scanView } from './views/scan.js';
import { docView } from './views/doc.js';
import { pageView, cropView } from './views/page.js';
import { markView } from './views/mark.js';

const app = document.getElementById('app'); let leave = () => {}, turn = 0, last = '';
nav.go = (hash, swap) => { if (swap) { history.replaceState(null, '', hash); route(); } else if (location.hash === hash) route(); else location.hash = hash; };
nav.reload = () => route();

async function shared() { // photos and PDFs sent from another app
  const box = await caches.open('flatbed-shared'), files = [];
  for (const k of await box.keys()) { const r = await box.match(k); files.push(new File([await r.blob()], decodeURIComponent(r.headers.get('x-name') || 'Shared'), { type: r.headers.get('content-type') })); await box.delete(k); }
  const id = files.length && await addFiles(files); return { move: id ? `#/doc/${id}` : '#/' };
}
function pick([kind, id, sub, pageId, act, extra]) {
  if (kind === 'scan') return scanView(id, sub);
  if (kind === 'doc' && sub === 'page') return act === 'crop' ? cropView(id, pageId) : act === 'mark' ? markView(id, pageId, extra) : pageView(id, pageId);
  if (kind === 'doc') return docView(id);
  return ({ files: () => filesView(id), bin: binView, tools: toolsView, settings: settingsView, shared }[kind] || homeView)();
}
async function route() {
  const mine = ++turn, at = location.hash, parts = at.replace(/^#\/?/, '').split('/'); let view;
  try { view = await pick(parts); } catch (e) {
    console.error(e); if (parts[0]) { go('#/', true); return; }
    view = { el: h('main', { class: 'plain' }, h('div', { class: 'empty' }, h('h1', {}, 'Flatbed cannot store pages here'), h('p', {}, 'Your browser is blocking storage, which often happens in private windows. Open Flatbed in a normal window.'))) };
  }
  if (mine !== turn) { view?.stop?.(); return; }
  if (!view || view.move) { go(view ? view.move : '#/', true); return; }
  leave(); document.querySelectorAll('dialog.sheet').forEach(d => d.close());
  const y = at === last ? scrollY : 0; last = at; leave = view.stop || (() => {}); app.replaceChildren(view.el); scrollTo(0, y);
}
addEventListener('hashchange', route);
addEventListener('store-blocked', () => app.replaceChildren(h('main', { class: 'plain' }, h('div', { class: 'empty' }, h('h1', {}, 'Close the other Flatbed tab'), h('p', {}, 'An older version of Flatbed is still open. Close it and this page continues by itself. Your documents are safe.')))));
gate().then(() => { route(); sweep().catch(() => {}); });
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search === '?sw')) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { // fetch the PDF library early, so PDFs work offline too
    if (!navigator.connection?.saveData) setTimeout(() => ['pdf/pdf.js', 'pdf/pdf.worker.js', 'pdf/pdf-lib.js'].forEach(f => fetch(`vendor/${f}`).catch(() => {})), 4000);
  }).catch(() => {});
}
addEventListener('unhandledrejection', e => { console.warn(e.reason); if (e.reason?.name === 'QuotaExceededError') toast('This device is out of storage.'); });
