// Text recognition with Tesseract, running on this device.
import { getPage, editPage } from './store.js';

export const LANGS = [['eng', 'English'], ['ben', 'বাংলা'], ['eng+ben', 'Both']];
let current = null, report = () => {};
async function engine(lang) {
  if (current?.lang === lang) return current.worker;
  if (current) { await current.worker.terminate(); current = null; }
  const { default: Tesseract } = await import('../vendor/ocr/tesseract.esm.min.js'), at = new URL('../vendor/ocr', import.meta.url).href;
  const worker = await Tesseract.createWorker(lang.split('+'), 1, { workerPath: `${at}/worker.min.js`, corePath: at, langPath: at, workerBlobURL: false, cacheMethod: 'none', logger: m => { if (m.status === 'recognizing text') report(m.progress); } });
  current = { lang, worker }; return worker;
}
// Reads each page in turn. progress(done, total, fraction of the current page)
export async function readPages(ids, lang, progress, stopped = () => false) {
  progress(0, ids.length, 0);
  const worker = await engine(lang);
  for (let i = 0; i < ids.length && !stopped(); i++) {
    report = f => progress(i, ids.length, f); report(0);
    const page = await getPage(ids[i]); if (!page?.out) continue;
    const { data } = await worker.recognize(page.out, {}, { text: true, blocks: true }), words = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) if (w.confidence > 30) words.push({ text: w.text, x0: w.bbox.x0, y0: l.bbox.y0, x1: w.bbox.x1, y1: l.bbox.y1 });
    await editPage(ids[i], { text: { lang, text: data.text.trim(), words } });
  }
  report = () => {};
}
