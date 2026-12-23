// Decoding, encoding and the page pipeline: photo -> corners -> flat, clean page.
import { getPage, editPage } from './store.js';
import { drawMarks } from './marks.js';

let seq = 0;
const waiting = new Map(), worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w.fail(new Error(data.error)); else w.done(data.ok); };
const ask = (msg, img) => new Promise((done, fail) => {
  const id = ++seq; waiting.set(id, { done, fail });
  worker.postMessage({ ...msg, id, img: { width: img.width, height: img.height, data: img.data } }, [img.data.buffer]);
});
export const detectIn = (imageData, fine = false) => ask({ op: 'detect', fine }, imageData);

export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
export const toJpeg = (c, q = 0.9) => new Promise((done, fail) => c.toBlob(b => (b ? done(b) : fail(new Error('Could not encode the image'))), 'image/jpeg', q));
export async function decode(blob) { // an <img> applies the camera's rotation tag everywhere
  const url = URL.createObjectURL(blob), img = new Image();
  try { img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
}
export function draw(src, max = Infinity) {
  const w = src.naturalWidth || src.videoWidth || src.width, h = src.naturalHeight || src.videoHeight || src.height, s = Math.min(1, max / Math.max(w, h)), c = canvas(w * s, h * s);
  c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height);
  return c;
}
const pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);

// Photos are kept at up to 3200 px, enough for 300 dpi A4 and within Safari's canvas limits.
export async function preparePhoto(blob) {
  const c = draw(await decode(blob), 3200);
  return { photo: await toJpeg(c, 0.92), width: c.width, height: c.height };
}
export const whole = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
// Found corners sit exactly on the paper's edge; step just inside so no desk shows.
const tuck = q => { const c = [0, 1].map(k => q.reduce((t, p) => t + p[k], 0) / 4); return q.map(p => p.map((v, k) => v + (c[k] - v) * 0.007)); };
export async function findSheet(photo) {
  const c = draw(await decode(photo)), found = await detectIn(pixels(c), true);
  return found && tuck(found.quad);
}

const jobs = new Map(); let chain = Promise.resolve();
const listeners = new Set();
export const onPage = f => { listeners.add(f); return () => listeners.delete(f); };
// Brings a page's finished image up to date. One page at a time, to keep memory down.
export function develop(pageId) {
  if (jobs.has(pageId)) return jobs.get(pageId);
  const job = chain.then(async () => {
    jobs.delete(pageId);
    let page = await getPage(pageId); if (!page) return null;
    const px = pixels(draw(await decode(page.photo)));
    if (!page.quad) {
      const found = await detectIn(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), true);
      page = await editPage(pageId, p => ({ quad: p.quad || (found ? tuck(found.quad) : whole(px.width, px.height)), found: !!found })); if (!page) return null;
    }
    const { quad, rot, filter, adj } = page, res = await ask({ op: 'page', quad, rot, filter, adj }, px), c = canvas(res.width, res.height);
    c.getContext('2d').putImageData(new ImageData(res.data, res.width, res.height), 0, 0);
    let base = null; if (page.marks?.length) { base = await toJpeg(c, 0.92); await drawMarks(c, page.marks); } // the unmarked page is kept so marks stay editable
    const out = await toJpeg(c, 0.9), thumb = await toJpeg(draw(c, 640), 0.82);
    page = await editPage(pageId, { out, base, thumb, ow: c.width, oh: c.height, stale: false });
    listeners.forEach(f => f(page));
    return page;
  });
  jobs.set(pageId, job); chain = job.catch(() => {});
  return job;
}
// A flat copy of part of a photo, for composing ID cards.
export async function flatCopy(photo, quad) {
  const res = await ask({ op: 'page', quad, rot: 0, filter: 'original' }, pixels(draw(await decode(photo)))), c = canvas(res.width, res.height);
  c.getContext('2d').putImageData(new ImageData(res.data, res.width, res.height), 0, 0); return c;
}
// A page that is already flat, such as one from a PDF.
export async function flatPage(c, quality = 0.88) {
  const photo = await toJpeg(c, quality);
  return { photo, out: photo, thumb: await toJpeg(draw(c, 640), 0.82), width: c.width, height: c.height, ow: c.width, oh: c.height, quad: whole(c.width, c.height), filter: 'original', stale: false };
}
