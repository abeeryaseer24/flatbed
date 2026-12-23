// Settings: defaults, lock, backup, storage.
import { h, icon, row, choice, dialog, toast, askText, confirmed, pickFiles, bytes } from '../ui.js';
import * as db from '../store.js';
import { tabs, go, nav, count, failed } from '../app.js';
import { LANGS } from '../ocr.js';
import { lockOn, setPin, clearPin, rightPin } from '../lock.js';
import { makeBackup, restoreBackup } from '../backup.js';
import { delivery } from '../export.js';

const keep = (k, d) => localStorage.getItem(k) || d;
const pick = (icon, title, key, fallback, options, note) => { const now = () => options.find(o => o[0] === keep(key, fallback))?.[1] || ''; const r = row(icon, title, now(), () => { const c = choice(title, options, keep(key, fallback), v => { localStorage.setItem(key, v); r.querySelector('small').textContent = now(); d.close(); }); c.classList.add('wrap'); const d = dialog(title, note ? h('p', { class: 'say' }, note) : '', c); }); return r; };
const pinCheck = v => (/^\d{4,8}$/.test(v) ? '' : 'Use 4 to 8 digits.'), digits = { inputMode: 'numeric', maxLength: 8 };
async function lock() {
  if (lockOn()) {
    const old = await askText('Turn off app lock', { type: 'password', label: 'Current PIN', ok: 'Turn off', props: digits }); if (!old) return; if (await rightPin(old)) { clearPin(); toast('App lock is off'); nav.reload(); } else toast('That is not the PIN.'); return;
  }
  const a = await askText('App lock', { type: 'password', label: 'New PIN', ok: 'Next', note: 'Asked for when Flatbed opens. It keeps others out of the app but does not encrypt your files. A forgotten PIN cannot be recovered.', check: pinCheck, props: digits }); if (!a) return;
  const b = await askText('Repeat the PIN', { type: 'password', label: 'Same PIN again', ok: 'Turn on', check: v => (v === a ? '' : 'The two do not match.'), props: digits }); if (b) { await setPin(a); toast('App lock is on'); nav.reload(); }
}
function backup() {
  const note = h('p', { class: 'note', role: 'status' }, 'Collecting your documents'), out = delivery(() => d.close()), d = dialog('Backup', note, out.el);
  makeBackup((i, n) => { note.textContent = `Page ${i} of ${n}`; }).then(f => { out.set([f]); localStorage.setItem('backed', Date.now()); note.textContent = `${bytes(f.size)}. Keep it somewhere safe, such as your files or cloud drive. It is not encrypted.`; }).catch(e => { console.warn(e); note.textContent = 'The backup could not be made. There may not be enough free space.'; });
}
async function restore() { const [f] = await pickFiles('.zip,application/zip'); if (!f) return; try { const n = await restoreBackup(f, (i, t) => toast(`Restoring ${i} of ${t}`)); toast(n ? `${count(n, 'document')} restored` : 'Everything in that backup is already here.'); nav.reload(); } catch (e) { if (e?.name === 'QuotaExceededError') failed(e); else { console.warn(e); toast('That file is not a Flatbed backup.'); } } }
export async function settingsView() {
  const use = await navigator.storage?.estimate?.().catch(() => null), docs = await db.allDocs(), last = Number(localStorage.getItem('backed')), auto = h('input', { type: 'checkbox', class: 'tick', checked: localStorage.getItem('auto') === '1', onchange: () => localStorage.setItem('auto', auto.checked ? '1' : '0') });
  const part = (name, ...rows) => h('section', {}, h('h2', {}, name), h('div', { class: 'rows' }, rows));
  return { el: h('main', { class: 'plain' }, h('header', { class: 'top' }, h('h1', { class: 'brand' }, 'Settings')), h('div', { class: 'groups' },
    part('Scanning', pick('sliders', 'Look for new pages', 'look', 'clean', [['clean', 'Clean'], ['vivid', 'Vivid'], ['original', 'Original'], ['grey', 'Grey'], ['bw', 'B&W']]), h('label', { class: 'row' }, icon('auto'), h('span', { class: 'grow' }, h('strong', {}, 'Automatic photos'), h('small', {}, 'Takes the photo when the page holds still')), auto), pick('text', 'Text language', 'lang', 'eng', LANGS)),
    part('Export', pick('page', 'Paper', 'size', 'a4', [['a4', 'A4'], ['letter', 'Letter'], ['fit', 'Same as page']]), pick('squeeze', 'Quality', 'quality', 'standard', [['small', 'Small file'], ['standard', 'Standard'], ['best', 'Best']])),
    part('Your documents', row('lock', 'App lock', lockOn() ? 'On' : 'Off', lock), row('save', 'Back up', last ? `Last made ${new Date(last).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Never backed up', backup), row('open', 'Restore a backup', 'Adds to what is here', restore), row('trash', 'Bin', '', () => go('#/bin')),
      row('bin', 'Erase everything', `${count(docs.length, 'document')}${use?.usage ? `, ${bytes(use.usage)} used` : ''}`, async () => { if (await confirmed('Erase everything?', 'Every document, folder and signature on this device is deleted for good, and settings are reset.', 'Erase everything')) { await db.wipe(); localStorage.clear(); go('#/'); toast('Everything was erased'); } })),
    part('About', row('home', 'Put Flatbed on your home screen', '', () => dialog('Home screen', h('p', { class: 'say' }, 'iPhone and iPad: open this page in Safari, tap Share, then Add to Home Screen.'), h('p', { class: 'say' }, 'Android: open the browser menu and tap Install app.'))),
      row('unlock', 'Privacy', 'Nothing is uploaded', () => dialog('Privacy', h('p', { class: 'say' }, 'Scans are processed and stored only in this browser on this device. There is no account and no tracking. Clearing the browser’s data deletes them, so make a backup now and then.'))))), tabs('settings')) };
}
