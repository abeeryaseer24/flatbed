// The camera in its different modes.
import { h, dialog, toast } from '../ui.js';
import * as db from '../store.js';
import { preparePhoto, develop, findSheet, flatCopy, canvas, toJpeg, whole, decode, draw } from '../imaging.js';
import { homography } from '../process.js';
import { cameraScreen, frameIn } from '../camera.js';
import { cropScreen } from '../crop.js';
import { go, failed, addPhotos } from '../app.js';

const CARD = 85.6 / 53.98, side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const shape = q => { const r = (side(q[0], q[1]) + side(q[2], q[3])) / (side(q[1], q[2]) + side(q[3], q[0])); return Math.max(r, 1 / r); };
const MODES = [['doc', 'Document'], ['id', 'ID card'], ['passport', 'Passport'], ['book', 'Book'], ['qr', 'QR code']];
export async function scanView(mode = 'doc', docId) {
  if (!MODES.some(m => m[0] === mode)) { docId = mode; mode = 'doc'; } // an old link
  const start = docId ? await db.getDoc(docId) : null; if (docId && !start) return null;
  const el = h('div', {}); let part = null; const show = p => { part?.stop?.(); part = p; el.replaceChildren(p.el); };
  const strip = h('nav', { class: 'modes', 'aria-label': 'Scan mode' }, MODES.map(([m, name]) => h('button', { type: 'button', 'aria-pressed': String(m === mode), onclick: () => { if (m !== mode) go(`#/scan/${m}${docId ? `/${docId}` : ''}`, true); } }, name)));
  const leave = id => go(id ? `#/doc/${id}` : '#/', true), seen = [];
  let id = docId;
  const into = async page => { if (!id) id = (await db.newDoc()).id; return db.addPage(id, page); };

  if (mode === 'doc') show(cameraScreen({ strip, count: start ? start.pages.length : 0, ondone: () => leave(id),
    onshot: async blob => { const p = await preparePhoto(blob), s = await into(p); develop(s.id).catch(failed); const url = URL.createObjectURL(p.photo); seen.push(url); return { url, count: (await db.getDoc(id)).pages.length }; },
    onfiles: async files => { toast('Adding photos'); id = await addPhotos(files, id); if (id) leave(id); } }));

  if (mode === 'book') {
    const shoot = async blob => {
      const p = await preparePhoto(blob), q = await findSheet(p.photo) || whole(p.width, p.height), [a, b, c, d, e, f, g] = homography(q), mid = v => { const k = homography(q)[7], z = g / 2 + k * v + 1; return [(a / 2 + b * v + c) / z, (d / 2 + e * v + f) / z]; }, top = mid(0), foot = mid(1);
      for (const quad of [[q[0], top, foot, q[3]], [top, q[1], q[2], foot]]) develop((await into({ ...p, quad })).id).catch(failed);
      const url = URL.createObjectURL(p.photo); seen.push(url); return { url, count: (await db.getDoc(id)).pages.length };
    };
    show(cameraScreen({ kind: 'book', strip, ask: 'Open the book flat, both pages in view', count: start ? start.pages.length : 0, ondone: () => leave(id), onshot: shoot, onfiles: async files => { toast('Splitting pages'); try { for (const f of files) await shoot(f); } catch (e) { failed(e); } if (id) leave(id); } }));
  }

  if (mode === 'id' || mode === 'passport') {
    const card = mode === 'id', cuts = [];
    async function finish() {
      toast('Placing it on a page'); const mm = 2480 / 210, page = canvas(2480, 3508), g = page.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2480, 3508);
      cuts.forEach((c, i) => { const long = (card ? 85.6 : 176) * mm, s = long / Math.max(c.width, c.height), w = c.width * s, hh = c.height * s, y = 3508 * (card ? (cuts.length > 1 ? [0.3, 0.62][i] : 0.36) : 0.4); g.imageSmoothingQuality = 'high'; g.drawImage(c, (2480 - w) / 2, y - hh / 2, w, hh); });
      const photo = await toJpeg(page, 0.93), s = await into({ photo, width: 2480, height: 3508, quad: whole(2480, 3508), filter: 'original' });
      if (!docId) await db.editDoc(id, { title: `${card ? 'ID card' : 'Passport'}, ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` });
      await develop(s.id); leave(id);
    }
    const ready = async blob => {
      const p = await preparePhoto(blob); let quad = await findSheet(p.photo);
      // Bands and photos on a card can look like its edge. Its shape is known, so use the frame when the outline does not fit.
      if (!quad || (card && Math.abs(shape(quad) / CARD - 1) > 0.12)) { const [x, y, w, hh] = frameIn(p.width, p.height, card ? CARD : p.width / p.height); quad = [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]]; }
      show(await cropScreen({ page: { ...p, quad }, title: card ? (cuts.length ? 'Back' : 'Front') : 'Passport', done: 'Next', oncancel: camera, onsave: async q => { try { cuts.push(await flatCopy(p.photo, q)); if (card && cuts.length < 2) camera(); else await finish(); } catch (e) { failed(e); } } }));
    };
    function camera() {
      show(cameraScreen({ kind: 'card', strip: cuts.length ? '' : strip, ratio: card ? CARD : 0, ask: card ? (cuts.length ? 'Now the back of the card' : 'Front of the card') : 'Open the passport flat, both pages in view', ondone: () => leave(docId), onshot: ready, onfiles: files => ready(files[0]).catch(failed),
        extra: cuts.length ? h('button', { type: 'button', class: 'link', onclick: () => finish().catch(failed) }, 'Front only') : h('span') }));
    }
    camera();
  }

  if (mode === 'qr') {
    const { default: jsQR } = await import('../../vendor/qr/jsqr.js'); let busy = false;
    const found = text => {
      busy = true; navigator.vibrate?.(20); const web = /^https?:\/\/\S+$/i.test(text);
      const d = dialog('QR code', h('p', { class: 'say code' }, text), h('footer', {}, h('button', { type: 'button', class: web ? 'second' : 'main', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied'); d.close(); } catch { toast('Copying is blocked here.'); } } }, 'Copy'), web ? h('a', { class: 'main', href: text, target: '_blank', rel: 'noopener noreferrer' }, 'Open link') : ''));
      d.addEventListener('close', () => { busy = false; });
    };
    const read = img => jsQR(img.data, img.width, img.height)?.data;
    show(cameraScreen({ kind: 'qr', strip, ask: 'Point the camera at a QR code', ondone: () => leave(docId), onframe: async img => { const t = !busy && read(img); if (t && !busy) found(t); },
      onfiles: async files => { try { const src = await decode(files[0]); for (const size of [1200, 700, 2000]) { const c = draw(src, size), t = read(c.getContext('2d').getImageData(0, 0, c.width, c.height)); if (t) { found(t); return; } } toast('No QR code was found in that picture.'); } catch (e) { failed(e); } } }));
  }
  return { el, stop() { part?.stop?.(); seen.forEach(URL.revokeObjectURL); } };
}
