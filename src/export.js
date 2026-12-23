// Builds files to share or save.
import { h, dialog, choice, toast, saveFiles, fileName, bytes } from './ui.js';
import { getPages } from './store.js';
import { decode, draw, toJpeg, develop, canvas } from './imaging.js';
import { buildPdf, jpegInfo } from './pdf.js';
import { docx, xlsx, table } from './office.js';
import { protect } from './pdfkit.js';
import { readPages } from './ocr.js';

const QUALITY = { small: [1400, 0.55], standard: [2000, 0.75], best: null };
const pref = (k, d) => localStorage.getItem(k) || d, two = n => String(n).padStart(2, '0');
const TEXT = ['txt', 'docx', 'xlsx'], TYPE = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

function stamp(c, text) { // repeated across the page so it cannot simply be cropped off
  const g = c.getContext('2d'), L = Math.max(c.width, c.height), size = L * 0.032; g.save(); g.translate(c.width / 2, c.height / 2); g.rotate(-Math.PI / 6); g.font = `600 ${size}px system-ui, sans-serif`; g.fillStyle = 'rgb(90 90 90 / .22)'; g.textAlign = 'center';
  const step = g.measureText(text).width + size * 3; for (let y = -L; y < L; y += size * 5) for (let x = -L, odd = Math.round(y / (size * 5)) % 2; x < L; x += step) g.fillText(text, x + (odd ? step / 2 : 0), y); g.restore();
}
function numbered(c, i, n) { const g = c.getContext('2d'), L = Math.max(c.width, c.height), t = `${i + 1} / ${n}`; g.font = `500 ${L * 0.013}px system-ui, sans-serif`; g.textAlign = 'center'; const w = g.measureText(t).width; g.fillStyle = 'rgb(255 255 255 / .8)'; g.fillRect((c.width - w) / 2 - L * 0.008, c.height - L * 0.032, w + L * 0.016, L * 0.021); g.fillStyle = '#333'; g.fillText(t, c.width / 2, c.height - L * 0.016); }

export async function build(title, pages, opt) {
  const name = fileName(title), { kind } = opt, texts = pages.map(p => p.text?.text || '');
  if (kind === 'txt') return [new File([texts.join('\n\n\n')], `${name}.txt`, { type: 'text/plain' })];
  if (kind === 'docx') return [new File(await docx(texts), `${name}.docx`, { type: TYPE.docx })];
  if (kind === 'xlsx') return [new File(await xlsx(pages.map(p => (p.text?.words?.length ? table(p.text.words) : (p.text?.text || '').split('\n').map(l => [l])))), `${name}.xlsx`, { type: TYPE.xlsx })];
  const q = QUALITY[opt.quality], shots = [];
  if (kind === 'long') { // every page under the last, in one picture
    const imgs = []; let w = 1400; for (const p of pages) imgs.push(await decode(p.out));
    const tall = () => imgs.reduce((s, i) => s + Math.round((i.naturalHeight / i.naturalWidth) * w), 0); while (tall() * w > 1.6e7 || tall() > 16000) w = Math.round(w * 0.9);
    const c = canvas(w, tall()), g = c.getContext('2d'); let y = 0; for (const i of imgs) { const hh = Math.round((i.naturalHeight / i.naturalWidth) * w); g.drawImage(i, 0, y, w, hh); y += hh; }
    return [new File([await toJpeg(c, 0.85)], `${name}.jpg`, { type: 'image/jpeg' })];
  }
  for (const [i, p] of pages.entries()) {
    if (!q && !opt.watermark && !opt.numbers) { shots.push(p.out); continue; }
    const c = draw(await decode(p.out), q ? q[0] : Infinity); if (opt.watermark) stamp(c, opt.watermark); if (opt.numbers) numbered(c, i, pages.length);
    shots.push(await toJpeg(c, q ? q[1] : 0.92));
  }
  if (kind === 'jpg') return shots.map((b, i) => new File([b], shots.length > 1 ? `${name} ${two(i + 1)}.jpg` : `${name}.jpg`, { type: 'image/jpeg' }));
  const parts = [];
  for (let i = 0; i < pages.length; i++) {
    const jpeg = new Uint8Array(await shots[i].arrayBuffer()), info = jpegInfo(jpeg), k = info.width / pages[i].ow;
    parts.push({ jpeg, ...info, words: (pages[i].text?.words || []).map(w => ({ text: w.text, x0: w.x0 * k, y0: w.y0 * k, x1: w.x1 * k, y1: w.y1 * k })) });
  }
  let out = buildPdf(parts, { size: opt.size, title, per: opt.per }); if (opt.password) out = await protect(out, opt.password);
  return [new File([out], `${name}.pdf`, { type: 'application/pdf' })];
}

// Share and save buttons for finished files. The files are made ahead of the
// tap, because browsers only allow sharing straight after one.
export function delivery(close) {
  let files = null;
  const share = h('button', { type: 'button', class: 'main', disabled: true, onclick: async () => { try { await navigator.share({ files, title: files[0].name }); close(); } catch (e) { if (e.name !== 'AbortError') toast('Sharing did not work here. Save the file instead.'); } } }, 'Share');
  const keep = h('button', { type: 'button', class: 'second', disabled: true, onclick: () => { saveFiles(files); close(); toast(files.length > 1 ? `Saved ${files.length} files` : `Saved ${files[0].name}`); } }, 'Save to device');
  return { el: h('footer', {}, keep, share), set(f) { files = f; share.disabled = keep.disabled = !f; share.hidden = !!f && !navigator.canShare?.({ files: f }); keep.className = share.hidden ? 'main' : 'second'; } };
}

export async function exportDialog(doc, { ids, kind = 'pdf', focus } = {}) {
  let turn = 0, pages = (await getPages(doc)).filter(p => !ids || ids.includes(p.id));
  const opt = { kind, size: pref('size', 'a4'), quality: pref('quality', 'standard'), password: '', watermark: '', numbers: false, per: 1 };
  const note = h('p', { class: 'note', role: 'status' }), extra = h('div', {}), out = delivery(() => d.close());
  const field = (key, label, type, tip) => h('label', { class: 'labelled' }, h('span', {}, label), h('input', { class: 'field', type, value: opt[key], placeholder: tip, autocomplete: 'off', maxLength: 60, onchange: e => { opt[key] = e.target.value.trim(); make(); } }));
  const more = h('details', { open: !!focus }, h('summary', {}, 'Password, watermark, page numbers'));
  function controls() {
    const pic = ['pdf', 'jpg'].includes(opt.kind); more.replaceChildren(more.firstChild, ...(opt.kind === 'pdf' ? [field('password', 'Password', 'text', 'None')] : []), field('watermark', 'Watermark', 'text', 'None'), h('label', { class: 'row' }, h('span', { class: 'grow' }, 'Page numbers'), h('input', { type: 'checkbox', class: 'tick', checked: opt.numbers, onchange: e => { opt.numbers = e.target.checked; make(); } })));
    extra.replaceChildren(...(opt.kind === 'pdf' ? [choice('Paper', [['a4', 'A4'], ['letter', 'Letter'], ['fit', 'Same as page']], opt.size, v => { opt.size = v; localStorage.setItem('size', v); make(); }), pages.length > 1 ? choice('Pages on each sheet', [[1, '1'], [2, '2'], [4, '4']], opt.per, v => { opt.per = v; make(); }) : ''] : []),
      ...(pic ? [choice('Quality', [['small', 'Small file'], ['standard', 'Standard'], ['best', 'Best']], opt.quality, v => { opt.quality = v; localStorage.setItem('quality', v); make(); }), more] : []));
  }
  async function make() {
    const mine = ++turn; out.set(null); note.textContent = 'Preparing';
    try {
      for (const p of pages) if (!p.out || p.stale) await develop(p.id);
      const all = async () => { pages = (await getPages(doc)).filter(p => !ids || ids.includes(p.id)); }; await all();
      if (TEXT.includes(opt.kind)) {
        const left = pages.filter(p => !p.text).map(p => p.id);
        if (left.length) { try { await readPages(left, pref('lang', 'eng'), (i, n, f) => { if (mine === turn) note.textContent = f || i ? `Reading page ${i + 1} of ${n}` : 'Getting the text reader ready'; }, () => mine !== turn); } catch (e) { console.warn(e); if (mine === turn) note.textContent = navigator.onLine ? 'The text could not be read. Try again.' : 'Connect to the internet once so the text reader can be downloaded.'; return; } }
        await all();
      }
      const f = await build(doc.title, pages, opt); if (mine !== turn) return;
      out.set(f); const total = bytes(f.reduce((s, x) => s + x.size, 0)), read = pages.filter(p => p.text?.text).length, words = pages.filter(p => p.text?.words?.some(w => /[A-Za-z0-9]/.test(w.text))).length;
      note.textContent = opt.kind === 'pdf' ? `${total}. ${opt.password ? 'The password is needed to open it.' : words === pages.length ? 'English text in it can be searched and copied.' : words ? `Text can be searched on ${words} of ${pages.length} pages.` : 'To make it searchable, read the text first.'}`
        : opt.kind === 'jpg' ? `${f.length} ${f.length === 1 ? 'image' : 'images'}, ${total}.` : opt.kind === 'long' ? `One tall image, ${total}.` : !read ? 'No text was found on these pages.' : opt.kind === 'xlsx' ? `One sheet per page, ${total}. Check the columns before relying on them.` : `Text from ${read} of ${pages.length} pages, ${total}. Pictures and layout are not included.`;
    } catch (e) { console.warn(e); if (mine === turn) note.textContent = 'The file could not be made. Try the Small file quality.'; }
  }
  const kinds = choice('Format', [['pdf', 'PDF'], ['jpg', 'Images'], ['long', 'Long image'], ['docx', 'Word'], ['xlsx', 'Excel'], ['txt', 'Text']], kind, v => { opt.kind = v; controls(); make(); }); kinds.classList.add('wrap');
  const d = dialog(ids ? `Export ${ids.length === 1 ? 'page' : `${ids.length} pages`}` : 'Export', kinds, extra, note, out.el); d.addEventListener('close', () => { turn++; });
  controls(); if (focus) more.querySelector(focus === 'password' ? '.labelled input' : '.labelled:nth-of-type(2) input')?.focus(); make();
}
