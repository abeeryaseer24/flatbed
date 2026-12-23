// One page, large: look, crop, rotate, mark up, text.
import { h, round, tool, toast, choice, dialog, menu } from '../ui.js';
import * as db from '../store.js';
import { develop, onPage } from '../imaging.js';
import { cropScreen } from '../crop.js';
import { turnMarks } from '../marks.js';
import { go, nav, urls, failed } from '../app.js';
import { pickDoc } from '../pick.js';
import { exportDialog } from '../export.js';
import { printPages } from '../print.js';
import { textDialog } from '../text.js';

const FILTERS = [['clean', 'Clean'], ['vivid', 'Vivid'], ['original', 'Original'], ['grey', 'Grey'], ['bw', 'B&W']];
export async function pageView(docId, pageId) {
  const d = await db.getDoc(docId); let p = await db.getPage(pageId); if (!d || !p) return d ? { move: `#/doc/${docId}` } : null;
  const u = urls(), at = d.pages.indexOf(pageId), to = n => { if (d.pages[n]) go(`#/doc/${docId}/page/${d.pages[n]}`, true); }, here = `#/doc/${docId}/page/${pageId}`;
  const sheet = h('div', { class: 'paper big' }), busy = on => sheet.classList.toggle('busy', on);
  const show = q => { p = q; sheet.replaceChildren(q.out ? h('img', { src: u.link(q.out), alt: `Page ${at + 1}`, style: `--w:${q.ow};--h:${q.oh}` }) : h('span', { class: 'blank' }, 'Straightening')); busy(false); };
  show(p); if (!p.out || p.stale) { busy(true); develop(pageId).catch(failed); }
  const off = onPage(q => { if (q.id === pageId) show(q); });
  const change = async edit => { busy(true); try { await db.editPage(pageId, q => ({ ...edit(q), stale: true })); await develop(pageId); db.editDoc(docId, {}); } catch (e) { busy(false); failed(e); } };
  const remove = async () => { const undo = await db.removePages(docId, [pageId]), next = d.pages[at + 1] || d.pages[at - 1]; go(next ? `#/doc/${docId}/page/${next}` : `#/doc/${docId}`, true); toast('Page deleted', 'Undo', async () => { await undo(); go(here, true); }); };
  function adjust() {
    const v = { b: 0, c: 0, ...p.adj }, slide = (k, name) => h('label', { class: 'labelled' }, h('span', {}, name), h('input', { type: 'range', min: -100, max: 100, step: 5, value: v[k], onchange: e => { v[k] = Number(e.target.value); change(() => ({ adj: { ...v } })); } }));
    const one = dialog('Adjust', slide('b', 'Brightness'), slide('c', 'Contrast'), h('footer', {}, h('button', { type: 'button', class: 'second', onclick: () => { v.b = v.c = 0; one.querySelectorAll('input').forEach(i => { i.value = 0; }); change(() => ({ adj: null })); } }, 'Reset'),
      d.pages.length > 1 ? h('button', { type: 'button', class: 'second', onclick: async () => { one.close(); toast('Applying to every page'); try { for (const i of d.pages) if (i !== pageId) { await db.editPage(i, () => ({ filter: p.filter, adj: p.adj, stale: true })); await develop(i); } db.editDoc(docId, {}); toast('All pages now look like this one'); } catch (e) { failed(e); } } }, 'Use on all pages') : '', h('button', { type: 'button', class: 'main', onclick: () => one.close() }, 'Done')));
    one.classList.add('low');
  }
  const more = () => menu(`Page ${at + 1}`, [['share', 'Export this page', () => exportDialog(d, { ids: [pageId], kind: 'jpg' })], ['print', 'Print this page', () => printPages(d, [pageId]).catch(failed)],
    ['copy', 'Copy to another document', async () => { const t = await pickDoc('Copy to', { not: [docId], create: 'New document' }); if (t) { await db.sendPages(docId, [pageId], t, true); toast('Page copied', 'Open', () => go(`#/doc/${t}`)); } }],
    ['move', 'Move to another document', async () => { const t = await pickDoc('Move to', { not: [docId], create: 'New document' }); if (t) { await db.sendPages(docId, [pageId], t, false); const next = d.pages[at + 1] || d.pages[at - 1]; go(next ? `#/doc/${docId}/page/${next}` : `#/doc/${docId}`, true); toast('Page moved', 'Open', () => go(`#/doc/${t}`)); } }], ['bin', 'Delete page', remove]]);
  const stage = h('div', { class: 'stage' }, sheet); let sx = null, sy = 0;
  stage.addEventListener('pointerdown', e => { sx = e.isPrimary && !(visualViewport?.scale > 1.05) ? e.clientX : null; sy = e.clientY; });
  stage.addEventListener('pointerup', e => { if (sx == null) return; const dx = e.clientX - sx; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.clientY - sy)) to(at + (dx < 0 ? 1 : -1)); sx = null; });
  stage.addEventListener('dragstart', e => e.preventDefault());
  const keys = e => { if (e.target.matches('input,textarea') || document.querySelector('dialog')) return; if (e.key === 'ArrowLeft') to(at - 1); if (e.key === 'ArrowRight') to(at + 1); }; addEventListener('keydown', keys);
  return { stop() { off(); u.free(); removeEventListener('keydown', keys); }, el: h('main', { class: 'mat single' },
    h('header', { class: 'bar' }, round('back', 'All pages', () => go(`#/doc/${docId}`, true)), h('span', { class: 'gap' }), round('next', 'Previous page', () => to(at - 1), { disabled: at === 0, class: 'round flip' }), h('h1', {}, `${at + 1} of ${d.pages.length}`), round('next', 'Next page', () => to(at + 1), { disabled: at === d.pages.length - 1 }), h('span', { class: 'gap' }), round('more', 'More', more)),
    stage, h('footer', { class: 'edit' }, choice('Look', FILTERS, p.filter, v => change(() => ({ filter: v }))),
      h('div', { class: 'tools' }, tool('crop', 'Crop', () => go(`${here}/crop`)), tool('rotate', 'Rotate', () => change(q => ({ rot: (q.rot + 90) % 360, marks: turnMarks(q.marks, q.ow || 1, q.oh || 1), text: null }))), tool('sliders', 'Adjust', adjust), tool('pen', 'Mark up', () => go(`${here}/mark`)), tool('text', 'Text', () => textDialog(d, [pageId]))))) };
}
export async function cropView(docId, pageId) {
  const p = await db.getPage(pageId); if (!p) return null;
  const back = () => go(`#/doc/${docId}/page/${pageId}`, true);
  return cropScreen({ page: p, oncancel: back, onsave: async quad => { const had = p.marks?.length; await db.editPage(pageId, { quad, marks: [], text: null, stale: true }); db.editDoc(docId, {}); back(); if (had) toast('Cropping removed the markup'); } });
}
