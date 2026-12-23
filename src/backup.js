// Backup: one zip with every document, its photos, folders and signatures.
import { zip, unzip } from './zip.js';
import * as db from './store.js';

export async function makeBackup(progress = () => {}) {
  const docs = await db.everyDoc(), folders = await db.allFolders(), kit = await db.allKit(), pages = [], total = docs.reduce((n, d) => n + d.pages.length, 0);
  async function* files() {
    for (const d of docs) for (const id of d.pages) {
      const p = await db.getPage(id); if (!p) continue; const { photo, out, base, thumb, ...rest } = p; pages.push({ ...rest, stale: true }); progress(pages.length, total);
      yield [`photos/${id}.jpg`, photo]; if (thumb) yield [`thumbs/${id}.jpg`, thumb];
    }
    yield ['flatbed.json', JSON.stringify({ app: 'flatbed', version: 2, made: new Date().toISOString(), docs, folders, kit, pages })];
  }
  return new File(await zip(files()), `Flatbed backup ${new Date().toISOString().slice(0, 10)}.zip`, { type: 'application/zip' });
}
// Adds what is in the backup. Documents already here are left as they are.
export async function restoreBackup(file, progress = () => {}) {
  const z = await unzip(file), info = z.has('flatbed.json') && JSON.parse(await z.get('flatbed.json').text()); if (info?.app !== 'flatbed' || !Array.isArray(info.docs) || !Array.isArray(info.pages)) throw new Error('Not a Flatbed backup');
  const have = new Set((await db.everyDoc()).map(d => d.id)), known = new Set((await db.allFolders()).map(f => f.id)), pages = new Map(info.pages.map(p => [p.id, p])), fresh = info.docs.filter(d => !have.has(d.id)); let n = 0;
  if (info.folders?.length) await db.put('folders', ...info.folders.filter(f => !known.has(f.id))); if (info.kit?.length) await db.put('kit', ...info.kit);
  for (const d of fresh) {
    progress(++n, fresh.length); const ids = [];
    for (const id of d.pages) { const p = pages.get(id), photo = z.get(`photos/${id}.jpg`), thumb = z.get(`thumbs/${id}.jpg`); if (!p || !photo) continue; const copy = async b => new Blob([await b.arrayBuffer()], { type: 'image/jpeg' }); await db.put('pages', { ...p, photo: await copy(photo), thumb: thumb ? await copy(thumb) : null, out: null, base: null, stale: true }); ids.push(id); }
    await db.put('docs', { ...d, pages: ids });
  }
  return fresh.length;
}
