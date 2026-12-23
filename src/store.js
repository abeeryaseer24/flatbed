// Documents and pages, kept in IndexedDB on this device.
const open = new Promise((done, fail) => {
  const r = indexedDB.open('flatbed', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('pages', { keyPath: 'id' }); };
  r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error);
});
async function run(names, mode, work) {
  const db = await open;
  return new Promise((done, fail) => {
    const t = db.transaction(names, mode), req = work(t);
    t.oncomplete = () => done(req && req.result); t.onerror = t.onabort = () => fail(t.error);
  });
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const allDocs = async () => (await run(['docs'], 'readonly', t => t.objectStore('docs').getAll())).sort((a, b) => b.updated - a.updated);
export const getDoc = id => run(['docs'], 'readonly', t => t.objectStore('docs').get(id));
export const getPage = id => run(['pages'], 'readonly', t => t.objectStore('pages').get(id));
export const getPages = async doc => (await Promise.all(doc.pages.map(getPage))).filter(Boolean);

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
const editDocRaw = change('docs');
export const editDoc = (id, edit) => editDocRaw(id, d => ({ ...(typeof edit === 'function' ? edit(d) : edit), updated: Date.now() }));

export async function newDoc() {
  const now = new Date(), title = `Scan ${now.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}, ${now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  const doc = { id: uid(), title, created: +now, updated: +now, pages: [] };
  await run(['docs'], 'readwrite', t => { t.objectStore('docs').put(doc); });
  navigator.storage?.persist?.().catch(() => {});
  return doc;
}
export async function addPage(docId, page) {
  const p = { id: uid(), quad: null, rot: 0, filter: 'clean', out: null, text: null, ...page };
  await run(['pages'], 'readwrite', t => { t.objectStore('pages').put(p); });
  await editDoc(docId, d => ({ pages: [...d.pages, p.id] }));
  return p;
}
// Both return a function that puts everything back.
export async function removePage(docId, pageId) {
  const doc = await getDoc(docId), page = await getPage(pageId), at = doc.pages.indexOf(pageId);
  await editDoc(docId, d => ({ pages: d.pages.filter(p => p !== pageId) }));
  await run(['pages'], 'readwrite', t => { t.objectStore('pages').delete(pageId); });
  return async () => {
    await run(['pages'], 'readwrite', t => { t.objectStore('pages').put(page); });
    await editDoc(docId, d => { const pages = [...d.pages]; pages.splice(at, 0, pageId); return { pages }; });
  };
}
export async function removeDoc(id) {
  const doc = await getDoc(id), pages = await getPages(doc);
  await run(['docs', 'pages'], 'readwrite', t => { t.objectStore('docs').delete(id); doc.pages.forEach(p => t.objectStore('pages').delete(p)); });
  return () => run(['docs', 'pages'], 'readwrite', t => { t.objectStore('docs').put(doc); pages.forEach(p => t.objectStore('pages').put(p)); });
}
