// The text read from pages: read, correct, copy, share.
import { h, icon, dialog, choice, toast } from './ui.js';
import * as db from './store.js';
import { develop } from './imaging.js';
import { readPages, LANGS } from './ocr.js';
import { suggestName } from './name.js';
import { nav } from './app.js';

export async function textDialog(d, ids) {
  let lang = localStorage.getItem('lang') || 'eng', stop = false, running = false;
  const body = h('div', { class: 'texts' }), bar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Reading' }), note = h('p', { class: 'note', role: 'status' });
  const load = async () => (await Promise.all(ids.map(db.getPage))).filter(Boolean);
  async function fill() {
    const pages = await load(), some = pages.some(p => p.text);
    body.replaceChildren(...pages.filter(p => p.text).map(p => h('label', {}, ids.length > 1 ? h('span', {}, `Page ${d.pages.indexOf(p.id) + 1}`) : '', h('textarea', { value: p.text.text, rows: Math.min(14, Math.max(3, p.text.text.split('\n').length)), placeholder: 'No text was found on this page.', 'aria-label': `Text of page ${d.pages.indexOf(p.id) + 1}`, onchange: e => db.editPage(p.id, q => ({ text: { ...q.text, text: e.target.value } })) }))));
    const idea = /^Scan .+, .+/.test(d.title) && d.pages[0] === ids[0] ? suggestName(pages[0]?.text?.text) : ''; // only while the document still has its automatic name
    if (idea) body.prepend(h('button', { type: 'button', class: 'row', onclick: async () => { await db.editDoc(d.id, { title: idea }); dlg.close(); nav.reload(); toast(`Named ${idea}`); } }, icon('tag'), h('span', { class: 'grow' }, h('strong', {}, 'Use its first line as the name'), h('small', {}, idea))));
    copy.hidden = !some; read.textContent = some ? 'Read again' : 'Read text'; read.className = some ? 'second' : 'main';
    if (!running) note.textContent = some ? 'Check it against the page. Changes you make here are kept.' : 'Pages are read on this device. The first time, about 8 MB is downloaded, and after that it works offline.';
  }
  const read = h('button', { type: 'button', class: 'main', onclick: async () => {
    running = true; read.disabled = true; bar.hidden = false;
    try {
      for (const p of await load()) if (!p.out || p.stale) await develop(p.id);
      await readPages(ids, lang, (i, n, f) => { bar.value = (i + f) / n; note.textContent = f || i ? `Reading page ${i + 1} of ${n}` : 'Getting ready'; }, () => stop);
    } catch (e) { console.warn(e); running = false; await fill(); note.textContent = navigator.onLine ? 'The text could not be read. Try again.' : 'Connect to the internet once so the reader can be downloaded.'; bar.hidden = true; read.disabled = false; return; }
    running = false; bar.hidden = true; read.disabled = false; fill();
  } }, 'Read text');
  const copy = h('button', { type: 'button', class: 'main', hidden: true, onclick: async () => { const t = [...body.querySelectorAll('textarea')].map(x => x.value).join('\n\n'); try { await navigator.clipboard.writeText(t); toast('Text copied'); dlg.close(); } catch { body.querySelector('textarea').select(); note.textContent = 'Copying is blocked here. The text is selected, so copy it by hand.'; } } }, 'Copy text');
  const dlg = dialog('Text', choice('Language', LANGS, lang, v => { lang = v; localStorage.setItem('lang', v); }), body, bar, note, h('footer', {}, read, copy));
  dlg.addEventListener('close', () => { stop = true; }); fill();
}
