// Prints pages through the browser's own print window, one page to a sheet.
import { h, toast } from './ui.js';
import { getPages } from './store.js';
import { develop } from './imaging.js';

export async function printPages(doc, ids) {
  toast('Getting the pages ready'); const pick = async () => (await getPages(doc)).filter(p => !ids || ids.includes(p.id));
  for (const p of await pick()) if (!p.out || p.stale) await develop(p.id);
  const pages = (await pick()).filter(p => p.out), links = pages.map(p => URL.createObjectURL(p.out)), imgs = links.map(src => h('img', { src, alt: '' })), box = h('div', { class: 'printout' }, imgs.map(i => h('div', {}, i)));
  document.querySelector('.printout')?.remove(); await Promise.all(imgs.map(i => i.decode())); document.body.append(box); document.getElementById('toast').replaceChildren();
  const name = document.title; document.title = doc.title;
  const done = () => { document.title = name; box.remove(); links.forEach(URL.revokeObjectURL); }; // phones return from print() at once, so clean up when it really closes
  addEventListener('afterprint', () => setTimeout(done, 500), { once: true }); window.print();
}
