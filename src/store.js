// Documents, pages, folders and saved signatures, kept in IndexedDB on this device.
const open = new Promise((done, fail) => {
  const r = indexedDB.open('flatbed', 2);
  r.onupgradeneeded = () => { for (const s of ['docs', 'pages', 'folders', 'kit']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); location.reload(); }; done(r.result); }; r.onerror = () => fail(r.error);
  r.onblocked = () => dispatchEvent(new Event('store-blocked')); // an older version is open in another tab; this carries on once it closes
});
async function run(names, mode, work) {
  const db = await open;
  return new Promise((done, fail) => {
    const t = db.transaction(names, mode), req = work(t);
    t.oncomplete = () => done(req && req.result); t.onerror = t.onabort = () => fail(t.error);
  });
}
const get = (store, id) => run([store], 'readonly', t => t.objectStore(store).get(id));
const all = store => run([store], 'readonly', t => t.objectStore(store).getAll());
export const put = (store, ...items) => run([store], 'readwrite', t => { items.forEach(i => t.objectStore(store).put(i)); });
const drop = (store, id) => run([store], 'readwrite', t => { t.objectStore(store).delete(id); });
const DAY = 864e5, tidy = d => d && { folder: null, tags: [], trashed: 0, ...d };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const everyDoc = async () => (await all('docs')).map(tidy).sort((a, b) => b.updated - a.updated);
export const allDocs = async () => (await everyDoc()).filter(d => !d.trashed);
export const trashedDocs = async () => (await everyDoc()).filter(d => d.trashed);
export const getDoc = async id => tidy(await get('docs', id));
export const getPage = id => get('pages', id);
export const getPages = async doc => (await Promise.all(doc.pages.map(getPage))).filter(Boolean);
export const allFolders = async () => (await all('folders')).sort((a, b) => a.name.localeCompare(b.name));
export const allKit = () => all('kit');
export const dropKit = id => drop('kit', id);

// Read, change and write in one transaction, so background work never overwrites an edit.
const change = store => async (id, edit) => {
  const db = await open;
  return new Promise((done, fail) => {
    const t = db.transaction([store], 'readwrite'), s = t.objectStore(store), r = s.get(id); let v;
    r.onsuccess = () => { v = r.result; if (v) { Object.assign(v, typeof edit === 'function' ? edit(v) : edit); s.put(v); } };
    t.oncomplete = () => done(v); t.onerror = t.onabort = () => fail(t.error);
  });
};
export const editPage = change('pages');
export const editFolder = change('folders');
export const fileDoc = change('docs'); // filing changes leave the "last changed" date alone
export const editDoc = (id, edit) => fileDoc(id, d => ({ ...(typeof edit === 'function' ? edit(d) : edit), updated: Date.now() }));

export async function newDoc(name, folder = null) {
  const now = new Date(), title = name || `Scan ${now.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}, ${now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  const doc = { id: uid(), title, created: +now, updated: +now, pages: [], folder, tags: [], trashed: 0 };
  await put('docs', doc);
  navigator.storage?.persist?.().catch(() => {});
  return doc;
}
export async function addPage(docId, page) {
  const p = { id: uid(), quad: null, rot: 0, filter: localStorage.getItem('look') || 'clean', out: null, text: null, ...page };
  await put('pages', p);
  await editDoc(docId, d => ({ pages: [...d.pages, p.id] }));
  return p;
}
// Returns a function that puts the pages back.
export async function removePages(docId, ids) {
  const before = (await getDoc(docId)).pages, gone = await Promise.all(ids.map(getPage));
  await editDoc(docId, d => ({ pages: d.pages.filter(p => !ids.includes(p)) }));
  await run(['pages'], 'readwrite', t => { ids.forEach(i => t.objectStore('pages').delete(i)); });
  return async () => { await put('pages', ...gone); await editDoc(docId, d => ({ pages: [...before, ...d.pages.filter(p => !before.includes(p))] })); };
}
const copyPages = async ids => { const p = (await Promise.all(ids.map(getPage))).filter(Boolean).map(x => ({ ...x, id: uid() })); await put('pages', ...p); return p.map(x => x.id); };
// Moves or copies pages into another document.
export async function sendPages(from, ids, to, copy) {
  const list = copy ? await copyPages(ids) : ids;
  if (!copy) await editDoc(from, d => ({ pages: d.pages.filter(p => !ids.includes(p)) }));
  await editDoc(to, d => ({ pages: [...d.pages, ...list] }));
}
export async function copyDoc(id) {
  const d = await getDoc(id), now = Date.now(), c = { ...d, id: uid(), title: `${d.title} copy`, pages: await copyPages(d.pages), created: now, updated: now };
  await put('docs', c); return c;
}
export async function mergeDocs(ids, title) { // the originals stay
  const docs = await Promise.all(ids.map(getDoc)), out = await newDoc(title, docs[0].folder), list = [];
  for (const d of docs) list.push(...await copyPages(d.pages));
  await editDoc(out.id, { pages: list }); return out;
}
export const trashDocs = async ids => { for (const id of ids) await fileDoc(id, { trashed: Date.now() }); return async () => { for (const id of ids) await fileDoc(id, { trashed: 0 }); }; };
export async function purge(ids) {
  for (const id of ids) { const d = await getDoc(id); if (d) await run(['docs', 'pages'], 'readwrite', t => { t.objectStore('docs').delete(id); d.pages.forEach(p => t.objectStore('pages').delete(p)); }); }
}
export const sweep = async () => purge((await trashedDocs()).filter(d => Date.now() - d.trashed > 30 * DAY).map(d => d.id));

export async function newFolder(name, parent = null) { const f = { id: uid(), name, parent, created: Date.now() }; await put('folders', f); return f; }
export async function removeFolder(id) { // what is inside moves up one level
  const folders = await allFolders(), me = folders.find(f => f.id === id); if (!me) return;
  for (const f of folders) if (f.parent === id) await editFolder(f.id, { parent: me.parent });
  for (const d of await everyDoc()) if (d.folder === id) await fileDoc(d.id, { folder: me.parent });
  await drop('folders', id);
}
export const wipe = () => run(['docs', 'pages', 'folders', 'kit'], 'readwrite', t => { for (const s of ['docs', 'pages', 'folders', 'kit']) t.objectStore(s).clear(); });
