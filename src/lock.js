// App lock: a PIN asked for when Flatbed opens or comes back after a while.
// It keeps other people out of the app; it does not encrypt what is stored.
import { h, toast, confirmed } from './ui.js';
import { wipe } from './store.js';

const KEY = 'lock', AWAY = 60000, hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const digest = async (pin, salt) => hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 200000, salt: Uint8Array.from(salt.match(/../g), x => parseInt(x, 16)) }, await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']), 256));
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const lockOn = () => !!saved();
export const setPin = async pin => { const salt = hex(crypto.getRandomValues(new Uint8Array(16))); localStorage.setItem(KEY, JSON.stringify({ salt, hash: await digest(pin, salt) })); };
export const clearPin = () => localStorage.removeItem(KEY);
export const rightPin = async pin => { const s = saved(); return !s || await digest(pin, s.salt) === s.hash; };

let shown = null, left = 0;
export function gate() {
  if (!lockOn()) return Promise.resolve(); if (shown) return shown;
  shown = new Promise(done => {
    let pin = '', wrong = 0, wait = false; const dots = h('div', { class: 'dots', 'aria-hidden': 'true' }), say = h('p', { role: 'status' }, 'Enter your PIN');
    const draw = () => dots.replaceChildren(...[...Array(Math.max(4, pin.length))].map((_, i) => h('i', { class: i < pin.length ? 'on' : '' })));
    const press = d => { if (wait) return; if (d === 'del') pin = pin.slice(0, -1); else if (pin.length < 8) pin += d; draw(); };
    const enter = async () => { if (wait || !pin) return; wait = true; if (await rightPin(pin)) { removeEventListener('keydown', keys, true); el.close(); el.remove(); shown = null; done(); return; } wrong++; pin = ''; draw(); if (wrong >= 5) { say.textContent = 'Too many tries. Wait 30 seconds.'; setTimeout(() => { wait = false; say.textContent = 'Enter your PIN'; }, 30000); } else { say.textContent = 'That is not the PIN.'; wait = false; } };
    const keys = e => { if (document.querySelector('.sheet[open]')) return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter') { e.preventDefault(); enter(); } e.stopPropagation(); }; addEventListener('keydown', keys, true);
    const forgot = async () => { if (await confirmed('Forgot your PIN?', 'A PIN cannot be recovered. You can erase every document in Flatbed and start again.', 'Erase everything')) { await wipe(); localStorage.clear(); location.href = './'; } };
    const el = h('dialog', { class: 'gate', 'aria-label': 'Flatbed is locked' }, h('h1', {}, 'Flatbed'), say, dots, h('div', { class: 'pad10' }, ...'123456789'.split('').map(n => h('button', { type: 'button', onclick: () => press(n) }, n)), h('button', { type: 'button', class: 'word', onclick: () => press('del') }, 'Delete'), h('button', { type: 'button', onclick: () => press('0') }, '0'), h('button', { type: 'button', class: 'word', onclick: enter }, 'Open')), h('button', { type: 'button', class: 'link', onclick: forgot }, 'Forgot PIN'));
    el.addEventListener('cancel', e => e.preventDefault()); draw(); document.body.append(el); el.showModal();
  });
  return shown;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > AWAY) gate(); });
