// Element helper, icons, toast and dialogs.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k in e && k !== 'list' && k !== 'style') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const PATHS = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  photos: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.2h.01', plus: 'M12 5v14M5 12h14',
  crop: 'M7 2v15h15M2 7h15v15', rotate: 'M19 12a7 7 0 1 1-2.3-5.2M19 3v5h-5',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', text: 'M5 7V5h14v2M12 5v14M9 19h6',
  share: 'M12 15V3M8 7l4-4 4 4M6 11H4v10h16V11h-2', earlier: 'M20 12H5M10 7l-5 5 5 5', later: 'M4 12h15M14 7l5 5-5 5',
  torch: 'M8 3h8v4l-2 3v11h-4V10L8 7zM8 6h8M12 13v2', auto: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 12l2 2 4-4', home: 'M3 11l9-8 9 8M5.5 9.5V20h13V9.5M10 20v-6h4v6', folder: 'M3 6h6l2 2.500h10V19H3z', grid: 'M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z', list: 'M4 6h.01M4 12h.01M4 18h.01M8.500 6H20M8.500 12H20M8.500 18H20',
  gear: 'M12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M16 16l5 5', more: 'M5 11.6v.8h.4v-.8zM11.800 11.6v.8h.4v-.8zM18.600 11.6v.8h.4v-.8z', check: 'M4 12.500l5 5L20 6.500',
  id: 'M3 5h18v14H3zM8.500 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4M5.500 16c.5-3.500 5.500-3.500 6 0M14.500 9h4M14.500 12.500h4', passport: 'M5 3h14v18H5zM12 14a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M8.500 10.500h7M9 17.500h6', book: 'M12 6C9.500 4.500 6 4 3 4.500V19c3-.5 6.500 0 9 1.500 2.500-1.500 6-2 9-1.500V4.500C18 4 14.500 4.500 12 6zM12 6v14.500', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.500v2.500M20 14v6h-6M7 7h.01M17 7h.01M7 17h.01',
  page: 'M6 3h8l4 4v14H6zM14 3v4h4', pdf: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 15.500h6', merge: 'M4 4h7v7H4zM13 13h7v7h-7zM15 4h5v5M20 4l-6 6', split: 'M12 3v18M8 7H3v10h5M16 7h5v10h-5M5.500 10L3 12l2.500 2M18.500 10l2.500 2-2.500 2', squeeze: 'M12 3v6M9 6.500L12 9.500l3-3M12 21v-6M9 17.500l3-3 3 3M4 12h16', lock: 'M5 11h14v10H5zM8 11V7.500a4 4 0 0 1 8 0V11M12 15v2.500', unlock: 'M5 11h14v10H5zM8 11V7.500a4 4 0 0 1 7.700-1.500M12 15v2.500',
  word: 'M4 4h16v16H4zM7.500 9l1.700 6.500L12 9.500l2.800 6L16.500 9', sheet: 'M4 4h16v16H4zM4 9.300h16M4 14.600h16M10 4v16', sign: 'M3 17c4-1 7-12 9.500-12 2 0-3.500 11-1.500 11s2.500-4 4-4 .5 3.500 2 3.500 2-1 3-1.500M3 21h18', pen: 'M4 20l1-4.500L16 4.500 19.500 8 8.500 19zM13.500 7l3.500 3.500', marker: 'M8 14l7-10 5 3.500-7 10zM8 14l5 3.500-3 1.500-3-2zM4 21h7', cover: 'M3 8h18v8H3zM6 8l-3 4M11 8l-5 8M16 8l-5 8M21 8l-5 8', erase: 'M9 19L3.500 13.500 13 4l7 7-8 8zM8.500 8.500l7 7M9 19h11', undo: 'M8 5L4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9',
  tag: 'M3 4h8.500L21 13.500 13.500 21 3 11.500zM7.500 8h.01', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', sort: 'M7 4v16M3.500 16.500L7 20l3.500-3.500M13 6h8M13 11h6M13 16h4', sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5', stamp: 'M12 3c-3 0-3.500 2.500-2.500 5 .8 2 .5 4-1 5H5v4h14v-4h-3.500c-1.500-1-1.800-3-1-5 1-2.500.5-5-2.500-5zM5 21h14', long: 'M7 2h10v20H7zM10 7h4M10 12h4M10 17h4', move: 'M3 6h6l2 2.500h10V19H3zM9 14h6M12.500 11.500L15 14l-2.500 2.500', save: 'M12 3v12M8 11l4 4 4-4M4 17v4h16v-4', open: 'M12 21V9M8 13l4-4 4 4M4 7V3h16v4', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  print: 'M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7zM17.500 11h.01', camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', PATHS[name]); s.append(p); return s;
}
export const tool = (name, label, onclick, props = {}) => h('button', { type: 'button', class: 'tool', onclick, ...props }, icon(name), h('span', {}, label));
export const round = (name, label, onclick, props = {}) => h('button', { type: 'button', class: 'round', 'aria-label': label, title: label, onclick, ...props }, icon(name));

let timer;
export function toast(text, action, run) {
  const box = document.getElementById('toast'); clearTimeout(timer);
  box.replaceChildren(h('span', {}, text), action ? h('button', { type: 'button', onclick: () => { box.replaceChildren(); run(); } }, action) : '');
  timer = setTimeout(() => box.replaceChildren(), action ? 8000 : 4000);
}
export function dialog(title, ...body) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title }, h('header', {}, h('h2', {}, title), round('close', 'Close', () => d.close())), ...body);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal(); return d;
}
export function choice(name, options, value, onpick) { // options: [[value, label]]
  return h('fieldset', { class: 'choice' }, h('legend', {}, name), h('div', {}, options.map(([v, label]) => h('label', {}, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onpick(v) }), h('span', {}, label)))));
}

export const row = (name, title, note, onclick, props = {}) => h('button', { type: 'button', class: 'row', onclick, ...props }, name ? icon(name) : '', h('span', { class: 'grow' }, h('strong', {}, title), note ? h('small', {}, note) : ''));
// items: [icon, label, action, note]
export function menu(title, items) {
  const d = dialog(title, h('div', { class: 'rows' }, items.filter(Boolean).map(([i, label, run, note]) => row(i, label, note, () => { d.close(); run(); }))));
  return d;
}
export const confirmed = (title, text, yes) => new Promise(done => {
  let ok = false; const d = dialog(title, h('p', { class: 'say' }, text), h('footer', {}, h('button', { type: 'button', class: 'second', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'button', class: 'main bad', onclick: () => { ok = true; d.close(); } }, yes)));
  d.addEventListener('close', () => done(ok));
});
// Resolves to the text, or null when closed. check(value) may return a complaint.
export const askText = (title, { value = '', label = title, ok = 'Save', type = 'text', note = '', check, props = {} } = {}) => new Promise(done => {
  let out = null; const input = h('input', { class: 'field', type, value, 'aria-label': label, placeholder: label, enterKeyHint: 'done', autocomplete: 'off', ...props }), say = h('p', { class: 'note', role: 'status' }, note);
  const go = () => { const v = type === 'password' ? input.value : input.value.trim(), bad = !v ? 'Type something first.' : check?.(v); if (bad) { say.textContent = bad; say.classList.add('wrong'); input.focus(); return; } out = v; d.close(); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  const d = dialog(title, input, say, h('footer', {}, h('button', { type: 'button', class: 'second', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'button', class: 'main', onclick: go }, ok)));
  d.addEventListener('close', () => done(out)); input.focus(); if (value) input.select();
});
export const pickFiles = (accept, multiple = false) => new Promise(done => {
  const i = h('input', { type: 'file', accept, multiple, hidden: true, onchange: () => { done([...i.files]); i.remove(); } }); i.addEventListener('cancel', () => { done([]); i.remove(); }); document.body.append(i); i.click();
});
export const bytes = n => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export function saveFiles(files) {
  files.forEach((f, i) => setTimeout(() => { const url = URL.createObjectURL(f), a = h('a', { href: url, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }, i * 400));
}
export const fileName = s => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 120) || 'Scan';
