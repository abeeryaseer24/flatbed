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
  torch: 'M8 3h8v4l-2 3v11h-4V10L8 7zM8 6h8M12 13v2', auto: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 12l2 2 4-4', camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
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
