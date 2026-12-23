// Markup on a finished page. Every length is a share of the page's longer side,
// so marks survive rotation and any export size.
const COVER = '#000000', PAPER = '#ffffff';
const images = new Map();
export async function picture(url) {
  if (!images.has(url)) { const i = new Image(); i.src = url; await i.decode(); images.set(url, i); }
  return images.get(url);
}
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
// Half width and half height of a placed mark (text or signature).
export function extent(m) {
  if (m.k === 'sign') return [m.w / 2, (m.w * m.ar) / 2];
  const c = extent.ctx ||= document.createElement('canvas').getContext('2d'); c.font = `600 100px ${FONT}`;
  const lines = m.text.split('\n'); return [(Math.max(...lines.map(l => c.measureText(l).width)) / 100) * m.s / 2, (lines.length * 1.25 * m.s) / 2];
}
export function paint(ctx, m, L, img) {
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  if (m.k === 'pen' || m.k === 'hi' || m.k === 'erase') {
    ctx.strokeStyle = m.k === 'erase' ? PAPER : m.color; ctx.lineWidth = m.w * L;
    if (m.k === 'hi') { ctx.globalCompositeOperation = 'multiply'; ctx.lineCap = 'butt'; }
    ctx.beginPath(); m.pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * L, y * L)); if (m.pts.length === 1) ctx.lineTo(m.pts[0][0] * L + 0.1, m.pts[0][1] * L); ctx.stroke();
  } else if (m.k === 'cover') {
    const [[x0, y0], [x1, y1]] = m.pts; ctx.fillStyle = COVER; ctx.fillRect(Math.min(x0, x1) * L, Math.min(y0, y1) * L, Math.abs(x1 - x0) * L, Math.abs(y1 - y0) * L);
  } else {
    ctx.translate(m.x * L, m.y * L); ctx.rotate(((m.r || 0) * Math.PI) / 180);
    if (m.k === 'sign') { if (img) ctx.drawImage(img, (-m.w / 2) * L, ((-m.w * m.ar) / 2) * L, m.w * L, m.w * m.ar * L); } else {
      const lines = m.text.split('\n'), [hw, hh] = extent(m); ctx.fillStyle = m.color; ctx.font = `600 ${m.s * L}px ${FONT}`; ctx.textBaseline = 'middle';
      lines.forEach((t, i) => ctx.fillText(t, -hw * L, (-hh + (i + 0.5) * 1.25 * m.s) * L));
    }
  }
  ctx.restore();
}
export async function drawMarks(c, marks) {
  const ctx = c.getContext('2d'), L = Math.max(c.width, c.height);
  for (const m of marks) paint(ctx, m, L, m.k === 'sign' ? await picture(m.img) : null);
}
// The page turned a quarter clockwise; w and h are its size before the turn.
export function turnMarks(marks, w, h) {
  const L = Math.max(w, h), H = h / L, t = ([x, y]) => [H - y, x];
  return (marks || []).map(m => { if (m.pts) return { ...m, pts: m.pts.map(t) }; const [x, y] = t([m.x, m.y]); return { ...m, x, y, r: ((m.r || 0) + 90) % 360 }; });
}
