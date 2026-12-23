// Corner editor. Works on the photo as it was taken, in photo pixels.
import { h, round, tool, toast } from './ui.js';
import { decode, findSheet, whole } from './imaging.js';

const convex = q => q.every((p, i) => { const a = q[(i + 1) % 4], b = q[(i + 2) % 4]; return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]) > 1; });
const NAMES = ['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner', 'Top side', 'Right side', 'Bottom side', 'Left side'];

export async function cropScreen({ page, onsave, oncancel, title = 'Adjust corners', done = 'Done' }) {
  const img = await decode(page.photo), W = page.width, H = page.height; img.alt = 'Photo to crop'; img.draggable = false;
  const url = URL.createObjectURL(page.photo); img.src = url;
  let q = (page.quad || whole(W, H)).map(p => [...p]), scale = 1;
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), shade = document.createElementNS(ns, 'path'), line = document.createElementNS(ns, 'polygon');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-hidden', 'true'); shade.setAttribute('class', 'shade'); line.setAttribute('class', 'outline'); svg.append(shade, line);
  const loupe = h('canvas', { class: 'loupe', hidden: true, width: 264, height: 264 }), lctx = loupe.getContext('2d');
  const grips = NAMES.map((name, i) => h('button', { type: 'button', class: i < 4 ? 'grip' : 'grip side', 'aria-label': `${name}. Arrow keys move it.` }));
  const frame = h('div', { class: 'photo' }, img, svg, grips, loupe), stage = h('div', { class: 'stage' }, frame);
  const spot = i => (i < 4 ? q[i] : [(q[i - 4][0] + q[(i - 3) % 4][0]) / 2, (q[i - 4][1] + q[(i - 3) % 4][1]) / 2]);

  function paint() {
    const s = q.map(p => p.join()).join(' '); line.setAttribute('points', s); shade.setAttribute('d', `M0 0H${W}V${H}H0ZM${q.map(p => p.join(' ')).join('L')}Z`);
    grips.forEach((g, i) => {
      const [x, y] = spot(i); g.style.left = `${(x / W) * 100}%`; g.style.top = `${(y / H) * 100}%`;
      if (i > 3) { const a = q[i - 4], b = q[(i - 3) % 4]; g.style.setProperty('--turn', `${Math.atan2(b[1] - a[1], b[0] - a[0])}rad`); }
    });
  }
  function fit() { const r = stage.getBoundingClientRect(); scale = Math.min((r.width - 40) / W, (r.height - 40) / H); frame.style.width = `${W * scale}px`; frame.style.height = `${H * scale}px`; }
  function move(i, x, y) { // corners move freely, sides slide both their corners
    const n = q.map(p => [...p]), put = (k, px, py) => { n[k] = [Math.min(W, Math.max(0, px)), Math.min(H, Math.max(0, py))]; };
    if (i < 4) put(i, x, y); else {
      const a = i - 4, b = (i - 3) % 4, len = Math.hypot(q[b][0] - q[a][0], q[b][1] - q[a][1]) || 1, nx = -(q[b][1] - q[a][1]) / len, ny = (q[b][0] - q[a][0]) / len, m = spot(i), d = (x - m[0]) * nx + (y - m[1]) * ny;
      put(a, q[a][0] + nx * d, q[a][1] + ny * d); put(b, q[b][0] + nx * d, q[b][1] + ny * d);
    }
    if (convex(n)) { q = n; paint(); }
  }
  function look(i) {
    const [x, y] = spot(i), zoom = Math.max(1, scale * 2.4 * 2), R = 132, k = 1 / zoom;
    lctx.fillStyle = '#000'; lctx.fillRect(0, 0, 264, 264); lctx.drawImage(img, x - R * k, y - R * k, 264 * k, 264 * k, 0, 0, 264, 264);
    lctx.strokeStyle = '#f4d35e'; lctx.lineWidth = 3; lctx.beginPath(); q.forEach((p, n) => lctx[n ? 'lineTo' : 'moveTo'](R + (p[0] - x) * zoom, R + (p[1] - y) * zoom)); lctx.closePath(); lctx.stroke();
    loupe.classList.toggle('right', x / W < 0.5);
  }
  grips.forEach((g, i) => {
    let off = null;
    const at = e => { const r = frame.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
    g.addEventListener('pointerdown', e => { e.preventDefault(); g.focus(); g.setPointerCapture(e.pointerId); const p = at(e), s = spot(i); off = [s[0] - p[0], s[1] - p[1]]; loupe.hidden = false; look(i); });
    g.addEventListener('pointermove', e => { if (!off) return; const p = at(e); move(i, p[0] + off[0], p[1] + off[1]); look(i); });
    const end = () => { off = null; loupe.hidden = true; }; g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    g.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const s = spot(i), k = (e.shiftKey ? 10 : 2) / scale; move(i, s[0] + d[0] * k, s[1] + d[1] * k); });
  });
  const el = h('main', { class: 'crop' }, h('header', { class: 'bar' }, round('close', 'Cancel', oncancel), h('h1', {}, title), h('button', { type: 'button', class: 'main', onclick: () => onsave(q) }, done)), stage,
    h('footer', { class: 'tools' }, tool('auto', 'Find page', async () => { const f = await findSheet(page.photo); if (f) { q = f; paint(); } else toast('No page edges found. Drag the corners instead.'); }), tool('photos', 'Whole photo', () => { q = whole(W, H); paint(); })));
  const watch = new ResizeObserver(fit); watch.observe(stage); paint();
  return { el, stop() { watch.disconnect(); URL.revokeObjectURL(url); } };
}
