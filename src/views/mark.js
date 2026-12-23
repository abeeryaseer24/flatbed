// Markup: pen, highlighter, text, signature, blackout and whiteout.
import { h, round, tool, toast, dialog, confirmed } from '../ui.js';
import * as db from '../store.js';
import { decode, develop, draw } from '../imaging.js';
import { paint, picture, extent } from '../marks.js';
import { go, failed } from '../app.js';

const INKS = [['#1a1a1a', 'Black'], ['#1f4fb8', 'Blue'], ['#c3271b', 'Red'], ['#17734a', 'Green']], GLOW = [['#ffe95c', 'Yellow'], ['#9ff0b0', 'Green'], ['#ffb8d6', 'Pink'], ['#a9dcff', 'Blue']];
const TOOLS = [['pen', 'pen', 'Pen'], ['hi', 'marker', 'Highlight'], ['text', 'text', 'Text'], ['sign', 'sign', 'Sign'], ['cover', 'cover', 'Black out'], ['erase', 'erase', 'White out']];

export const signatures = () => new Promise(async done => {
  let out = null; const kit = await db.allKit(), pad = h('canvas', { width: 900, height: 360, class: 'pad', 'aria-label': 'Draw your signature here' }), g = pad.getContext('2d'); let last = null, box = null;
  g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#14213d';
  const at = e => { const r = pad.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 900, ((e.clientY - r.top) / r.height) * 360]; }, grow = ([x, y]) => { box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y]; };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); last = at(e); grow(last); });
  pad.addEventListener('pointermove', e => { if (!last) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(q); g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; grow(p); } });
  for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { last = null; });
  const use = s => { out = s; d.close(); };
  const save = async () => { if (!box || box[2] - box[0] < 20) { toast('Draw your signature first.'); return; } const m = 8, x = Math.max(0, box[0] - m), y = Math.max(0, box[1] - m), w = Math.min(900, box[2] + m) - x, hh = Math.min(360, box[3] + m) - y, c = h('canvas', { width: Math.round(w), height: Math.round(hh) }); c.getContext('2d').drawImage(pad, -x, -y); const s = { id: db.uid(), img: c.toDataURL('image/png'), ar: hh / w }; await db.put('kit', s); use(s); };
  const list = h('div', { class: 'signs' }, kit.map(s => { const el = h('span', {}, h('button', { type: 'button', onclick: () => use(s) }, h('img', { src: s.img, alt: 'Saved signature' })), round('close', 'Delete signature', async () => { await db.dropKit(s.id); el.remove(); })); return el; }));
  const d = dialog('Signature', list, pad, h('footer', {}, h('button', { type: 'button', class: 'second', onclick: () => { g.clearRect(0, 0, 900, 360); box = null; } }, 'Clear'), h('button', { type: 'button', class: 'main', onclick: save }, 'Use this')));
  d.addEventListener('close', () => done(out));
});

export async function markView(docId, pageId, first) {
  const p = await db.getPage(pageId); if (!p) return null; if (!p.out || p.stale) return develop(pageId).then(() => markView(docId, pageId, first));
  const img = await decode(p.marks?.length && p.base ? p.base : p.out), W = img.naturalWidth, H = img.naturalHeight, L = Math.max(W, H);
  let marks = structuredClone(p.marks || []), past = [], mode = first || 'pen', ink = INKS[0][0], glow = GLOW[0][0], live = null, sel = null, drag = null, flat = null; const pics = new Map();
  for (const m of marks) if (m.k === 'sign') pics.set(m.img, await picture(m.img));
  const cv = h('canvas', { class: 'sheetcanvas', 'aria-label': 'Page to mark up' }), g = cv.getContext('2d'), stage = h('div', { class: 'stage' }, cv), colours = h('div', { class: 'inks', role: 'group', 'aria-label': 'Colour' }), bar = h('div', { class: 'tools' });
  const half = m => { const [a, b] = extent(m); return (m.r || 0) % 180 ? [b, a] : [a, b]; }, corner = m => { const [a, b] = half(m); return [m.x + a, m.y + b]; };
  function render() {
    if (!flat) return; g.drawImage(flat, 0, 0); const s = Math.max(cv.width, cv.height);
    for (const m of live ? [...marks, live] : marks) paint(g, m, s, pics.get(m.img));
    if (sel) { const [a, b] = half(sel), [cx, cy] = corner(sel), k = devicePixelRatio || 1; g.save(); g.strokeStyle = '#1f6f5c'; g.lineWidth = 2 * k; g.setLineDash([6 * k, 4 * k]); g.strokeRect((sel.x - a) * s, (sel.y - b) * s, 2 * a * s, 2 * b * s); g.setLineDash([]); g.fillStyle = '#f4d35e'; g.beginPath(); g.arc(cx * s, cy * s, 9 * k, 0, 7); g.fill(); g.stroke(); g.restore(); }
  }
  function fit() { const r = stage.getBoundingClientRect(), s = Math.min((r.width - 24) / W, (r.height - 24) / H), k = Math.min(3, devicePixelRatio || 1); if (s <= 0) return; cv.style.width = `${W * s}px`; cv.style.height = `${H * s}px`; cv.width = Math.round(W * s * k); cv.height = Math.round(H * s * k); flat = h('canvas', { width: cv.width, height: cv.height }); flat.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); render(); }
  const keep = () => { past.push(structuredClone(marks)); if (past.length > 40) past.shift(); }, at = e => { const r = cv.getBoundingClientRect(), s = Math.max(r.width, r.height); return [(e.clientX - r.left) / s, (e.clientY - r.top) / s, 1 / s]; };
  const hit = ([x, y, px]) => [...marks].reverse().find(m => { if (m.pts) return false; const [a, b] = half(m); return Math.abs(x - m.x) < Math.max(a, 16 * px) && Math.abs(y - m.y) < Math.max(b, 16 * px); });
  async function putText(x, y, old) {
    const t = await askMany(old?.text || ''); if (!t) return; keep(); if (old) old.text = t; else { sel = { k: 'text', text: t, color: ink, s: 0.022, x, y, r: 0 }; marks.push(sel); } refresh();
  }
  const askMany = value => new Promise(done => { let out = null; const area = h('textarea', { value, rows: 3, 'aria-label': 'Text' }), d = dialog('Text', area, h('footer', {}, h('button', { type: 'button', class: 'main', onclick: () => { out = area.value.trim(); d.close(); } }, 'Place text'))); d.addEventListener('close', () => done(out)); area.focus(); });
  async function putSign() { const s = await signatures(); if (!s) return; pics.set(s.img, await picture(s.img)); keep(); sel = { k: 'sign', img: s.img, ar: s.ar, w: 0.2, x: (W / L) / 2, y: (H / L) * 0.75, r: 0 }; marks.push(sel); refresh(); toast('Drag it into place. The yellow dot resizes it.'); }
  cv.addEventListener('pointerdown', e => {
    if (!e.isPrimary) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); const q = at(e), [x, y, px] = q;
    if (sel) { const [cx, cy] = corner(sel); if (Math.hypot(x - cx, y - cy) < 24 * px) { keep(); drag = { size: Math.hypot(cx - sel.x, cy - sel.y), from: sel.k === 'sign' ? sel.w : sel.s }; return; } }
    const m = mode === 'text' || mode === 'sign' || sel ? hit(q) : null;
    if (m) { if (m !== sel) { sel = m; refresh(); } keep(); drag = { dx: m.x - x, dy: m.y - y, tap: true }; return; }
    if (sel) { sel = null; refresh(); if (mode === 'text' || mode === 'sign') return; }
    if (mode === 'text') { putText(x, y); return; } if (mode === 'sign') return;
    live = mode === 'cover' ? { k: 'cover', pts: [[x, y], [x, y]] } : { k: mode, color: mode === 'hi' ? glow : ink, w: { pen: 0.0032, hi: 0.018, erase: 0.02 }[mode], pts: [[x, y]] }; render();
  });
  cv.addEventListener('pointermove', e => {
    const [x, y] = at(e);
    if (drag && sel) { drag.tap = false; if (drag.size) { const k = Math.hypot(x - sel.x, y - sel.y) / drag.size, v = Math.min(0.9, Math.max(0.008, drag.from * k)); if (sel.k === 'sign') sel.w = Math.max(0.03, v); else sel.s = Math.min(0.2, v); } else { sel.x = Math.min(W / L, Math.max(0, x + drag.dx)); sel.y = Math.min(H / L, Math.max(0, y + drag.dy)); } render(); return; }
    if (!live) return; if (live.k === 'cover') live.pts[1] = [x, y]; else for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) live.pts.push(at(q).slice(0, 2)); render();
  });
  const end = () => { if (drag) { if (drag.tap) past.pop(); drag = null; return; } if (!live) return; const m = live; live = null; if (m.k !== 'cover' || Math.abs(m.pts[0][0] - m.pts[1][0]) > 0.004) { keep(); marks.push(m); } refresh(); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', () => { live = drag = null; render(); });
  function refresh() {
    const set = mode === 'hi' ? GLOW : ['pen', 'text'].includes(mode) || sel?.k === 'text' ? INKS : [], now = mode === 'hi' ? glow : sel?.k === 'text' ? sel.color : ink;
    colours.replaceChildren(...set.map(([c, name]) => h('button', { type: 'button', style: `--c:${c}`, 'aria-label': name, 'aria-pressed': String(c === now), onclick: () => { if (mode === 'hi') glow = c; else { ink = c; if (sel?.k === 'text') { keep(); sel.color = c; } } refresh(); } })),
      h('span', { class: 'gap' }), sel ? h('button', { type: 'button', class: 'link', onclick: () => { keep(); marks = marks.filter(m => m !== sel); sel = null; refresh(); } }, 'Remove') : '', sel?.k === 'text' ? h('button', { type: 'button', class: 'link', onclick: () => putText(0, 0, sel) }, 'Edit') : '',
      round('undo', 'Undo', () => { if (past.length) { marks = past.pop(); sel = null; refresh(); } }, { disabled: !past.length }));
    bar.replaceChildren(...TOOLS.map(([m, i, label]) => tool(i, label, () => { mode = m; sel = null; refresh(); if (m === 'sign') putSign(); }, { 'aria-pressed': String(m === mode) }))); render();
  }
  const back = () => go(`#/doc/${docId}/page/${pageId}`, true);
  const save = async () => { const hides = marks.some(m => m.k === 'cover' || m.k === 'erase'), lost = hides && !!p.text; try { await db.editPage(pageId, { marks, stale: true, ...(hides ? { text: null } : {}) }); await develop(pageId); db.editDoc(docId, {}); back(); if (lost) toast('Hidden words were removed from the page’s text. Read the text again if you need it.'); } catch (e) { failed(e); } };
  const el = h('main', { class: 'mat single marking' }, h('header', { class: 'bar' }, round('close', 'Cancel', async () => { if (!past.length || await confirmed('Discard the changes?', 'The markup you just made will be lost.', 'Discard')) back(); }), h('h1', {}, 'Mark up'), h('span', { class: 'gap' }), h('button', { type: 'button', class: 'main', onclick: save }, 'Done')), stage, h('footer', { class: 'edit' }, colours, bar));
  const watch = new ResizeObserver(fit); watch.observe(stage); refresh(); if (mode === 'sign') requestAnimationFrame(putSign);
  return { el, stop() { watch.disconnect(); } };
}
