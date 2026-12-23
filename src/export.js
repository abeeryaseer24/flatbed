// Builds files to share or save.
import { h, dialog, choice, toast } from './ui.js';
import { getPages } from './store.js';
import { decode, draw, toJpeg, develop } from './imaging.js';
import { buildPdf, jpegInfo } from './pdf.js';

const QUALITY = { small: [1400, 0.55], standard: [2000, 0.75], best: null };
const pref = (k, d) => localStorage.getItem(k) || d;
const safe = s => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim() || 'Scan';
const bytes = n => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

async function build(doc, pages, { kind, size, quality }) {
  const name = safe(doc.title);
  if (kind === 'txt') return [new File([pages.map(p => p.text?.text || '').join('\n\n\n')], `${name}.txt`, { type: 'text/plain' })];
  const shots = [];
  for (const p of pages) shots.push(QUALITY[quality] ? await toJpeg(draw(await decode(p.out), QUALITY[quality][0]), QUALITY[quality][1]) : p.out);
  if (kind === 'jpg') return shots.map((b, i) => new File([b], shots.length > 1 ? `${name} ${String(i + 1).padStart(2, '0')}.jpg` : `${name}.jpg`, { type: 'image/jpeg' }));
  const parts = [];
  for (let i = 0; i < pages.length; i++) {
    const jpeg = new Uint8Array(await shots[i].arrayBuffer()), info = jpegInfo(jpeg), k = info.width / pages[i].ow;
    parts.push({ jpeg, ...info, words: (pages[i].text?.words || []).map(w => ({ text: w.text, x0: w.x0 * k, y0: w.y0 * k, x1: w.x1 * k, y1: w.y1 * k })) });
  }
  return [new File([buildPdf(parts, { size, title: doc.title })], `${name}.pdf`, { type: 'application/pdf' })];
}
function save(files) {
  files.forEach((f, i) => setTimeout(() => { const url = URL.createObjectURL(f), a = h('a', { href: url, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }, i * 400));
}
// The file is made ahead of the tap: browsers only allow sharing straight after one.
export async function exportDialog(doc) {
  const opt = { kind: 'pdf', size: pref('size', 'a4'), quality: pref('quality', 'standard') };
  let pages = await getPages(doc), files = null, turn = 0;
  const note = h('p', { class: 'note', role: 'status' }), extra = h('div', {});
  const share = h('button', { type: 'button', class: 'main', onclick: async () => { try { await navigator.share({ files, title: doc.title }); d.close(); } catch (e) { if (e.name !== 'AbortError') toast('Sharing did not work here. Save the file instead.'); } } }, 'Share');
  const keep = h('button', { type: 'button', class: 'second', onclick: () => { save(files); d.close(); toast(files.length > 1 ? `Saved ${files.length} images` : `Saved ${files[0].name}`); } }, 'Save to device');
  async function make() {
    const mine = ++turn; files = null; share.disabled = keep.disabled = true; share.hidden = false; note.textContent = 'Preparing';
    const read = pages.filter(p => p.text?.text).length, words = pages.filter(p => p.text?.words?.some(w => /[A-Za-z0-9]/.test(w.text))).length;
    extra.replaceChildren(...(opt.kind === 'pdf' ? [choice('Paper', [['a4', 'A4'], ['letter', 'Letter'], ['fit', 'Same as page']], opt.size, v => { opt.size = v; localStorage.setItem('size', v); make(); })] : []),
      ...(opt.kind !== 'txt' ? [choice('Quality', [['small', 'Small file'], ['standard', 'Standard'], ['best', 'Best']], opt.quality, v => { opt.quality = v; localStorage.setItem('quality', v); make(); })] : []));
    if (opt.kind === 'txt' && !read) { note.textContent = 'No text has been read from these pages yet. Close this and tap Read text first.'; return; }
    try {
      for (const p of pages) if (!p.out || p.stale) await develop(p.id);
      pages = await getPages(doc); const f = await build(doc, pages, opt); if (mine !== turn) return;
      files = f; const total = bytes(f.reduce((s, x) => s + x.size, 0));
      note.textContent = opt.kind === 'pdf' ? `${total}. ${words === pages.length ? 'English text in it can be searched and copied.' : words ? `Text can be searched on ${words} of ${pages.length} pages.` : 'To make it searchable, tap Read text before exporting.'}` : opt.kind === 'txt' ? `Text from ${read} of ${pages.length} pages, ${total}.` : `${f.length} ${f.length === 1 ? 'image' : 'images'}, ${total}.`;
      share.disabled = keep.disabled = false; share.hidden = !navigator.canShare?.({ files }); keep.className = share.hidden ? 'main' : 'second';
    } catch { if (mine === turn) note.textContent = 'The file could not be made. Try the Small file quality.'; }
  }
  const d = dialog('Export', choice('Format', [['pdf', 'PDF'], ['jpg', 'JPG'], ['txt', 'Text']], 'pdf', v => { opt.kind = v; make(); }), extra, note, h('footer', {}, keep, share));
  make();
}
