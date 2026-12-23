// Finds the four corners of a sheet of paper in a photo.
// Straight edges vote in a Hough transform, then every plausible quadrilateral
// is scored by how much real edge lies under its sides.

export function shrink(img, max) { // area-averaged copy, RGB floats
  const s = Math.max(1, Math.max(img.width, img.height) / max), w = Math.max(1, Math.round(img.width / s)), h = Math.max(1, Math.round(img.height / s));
  const out = new Float32Array(w * h * 3), d = img.data, step = Math.max(1, Math.floor(s / 4));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor((x * img.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / w));
    const y0 = Math.floor((y * img.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / h));
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = y0; j < y1; j += step) for (let i = x0; i < x1; i += step) { const p = (j * img.width + i) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; n++; }
    const o = (y * w + x) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
  }
  return { w, h, d: out };
}
function blur({ w, h, d }) {
  const K = [1, 4, 6, 4, 1], pass = (src, dx, dy) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let k = -2; k <= 2; k++) { const i = Math.min(w - 1, Math.max(0, x + k * dx)), j = Math.min(h - 1, Math.max(0, y + k * dy)); s += src[(j * w + i) * 3 + c] * K[k + 2]; }
      out[(y * w + x) * 3 + c] = s / 16;
    }
    return out;
  };
  return { w, h, d: pass(pass(d, 1, 0), 0, 1) };
}
function gradient({ w, h, d }) { // strongest channel wins, so white paper on a pale desk still shows
  const mag = new Float32Array(w * h), ang = new Float32Array(w * h), at = (x, y, c) => d[(y * w + x) * 3 + c];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let c = 0; c < 3; c++) {
    const gx = at(x + 1, y - 1, c) + 2 * at(x + 1, y, c) + at(x + 1, y + 1, c) - at(x - 1, y - 1, c) - 2 * at(x - 1, y, c) - at(x - 1, y + 1, c);
    const gy = at(x - 1, y + 1, c) + 2 * at(x, y + 1, c) + at(x + 1, y + 1, c) - at(x - 1, y - 1, c) - 2 * at(x, y - 1, c) - at(x + 1, y - 1, c);
    const m = Math.hypot(gx, gy), i = y * w + x;
    if (m > mag[i]) { mag[i] = m; ang[i] = Math.atan2(gy, gx); }
  }
  return { w, h, mag, ang };
}
function thin({ w, h, mag, ang }) { // keep only ridge pixels
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, dx = Math.round(Math.cos(ang[i])), dy = Math.round(Math.sin(ang[i]));
    if (mag[i] >= mag[i + dy * w + dx] && mag[i] >= mag[i - dy * w - dx]) out[i] = mag[i];
  }
  return out;
}
const meet = (a, b) => { // lines as {t, r}: x cos t + y sin t = r
  const d = Math.cos(a.t) * Math.sin(b.t) - Math.sin(a.t) * Math.cos(b.t);
  if (Math.abs(d) < 0.2) return null;
  return [(a.r * Math.sin(b.t) - b.r * Math.sin(a.t)) / d, (b.r * Math.cos(a.t) - a.r * Math.cos(b.t)) / d];
};
export const area = q => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

// Returns {quad: [[x,y] x4] clockwise from top left, score} in source pixels, or null.
export function detect(img, { fine = true } = {}) {
  const sm = blur(blur(shrink(img, 300))), g = gradient(sm), { w, h } = g, ridge = thin(g);
  const vals = Array.from(ridge).filter(v => v > 4).sort((a, b) => b - a);
  if (vals.length < 60) return null;
  // Print is far stronger than the edge of white paper on a pale desk, so the bar is capped.
  const cut = Math.max(9, Math.min(24, vals[Math.min(vals.length - 1, Math.round((w + h) * 2.2))]));

  const T = 180, R = Math.ceil(Math.hypot(w, h)), acc = new Float32Array(T * (2 * R + 1)), cos = [], sin = [];
  for (let t = 0; t < T; t++) { cos.push(Math.cos((t * Math.PI) / T)); sin.push(Math.sin((t * Math.PI) / T)); }
  const edge = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (ridge[i] < cut) continue;
    edge[i] = 1;
    const t0 = Math.round((g.ang[i] / Math.PI) * T), v = Math.min(1, ridge[i] / (cut * 4)) + 0.5;
    for (let k = -4; k <= 4; k++) { const t = (((t0 + k) % T) + T) % T, r = Math.round(x * cos[t] + y * sin[t]) + R; acc[t * (2 * R + 1) + r] += v; }
  }
  const peaks = [[], []]; // [near-vertical lines, near-horizontal lines]
  const order = [];
  for (let t = 0; t < T; t++) for (let r = 1; r < 2 * R; r++) {
    const i = t * (2 * R + 1) + r, v = acc[i] + 0.5 * (acc[i - 1] + acc[i + 1]);
    if (v > Math.min(w, h) * 0.12 && acc[i] >= acc[i - 1] && acc[i] >= acc[i + 1]) order.push([v, t, r - R]);
  }
  order.sort((a, b) => b[0] - a[0]);
  for (const [v, t, r] of order) {
    const P = peaks[t < 45 || t >= 135 ? 0 : 1];
    const near = P.some(p => { let dt = Math.abs(p.d - t), pr = p.r; if (dt > 90) { dt = 180 - dt; pr = -pr; } return dt < 7 && Math.abs(pr - r) < 7; });
    if (!near) P.push({ t: (t * Math.PI) / T, d: t, r, v });
  }
  const light = (x, y) => { const i = (Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 3; return sm.d[i] + sm.d[i + 1] + sm.d[i + 2]; };
  const lightest = (x, y, nx, ny) => { let v = 0; for (let o = 4; o <= 8; o++) v = Math.max(v, light(x + nx * o, y + ny * o)); return v; };
  // A page of print gives dozens of strong parallel lines that would crowd out a faint paper
  // edge. Rank lines by how far along them the tone really changes from one side to the other.
  const keep = fine ? 14 : 10;
  peaks.forEach((P, n) => {
    for (const p of P) {
      const nx = Math.cos(p.t), ny = Math.sin(p.t); let run = [0, 0];
      for (let u = 2; u < (n ? w : h) - 2; u += 2) {
        const x = n ? u : (p.r - u * ny) / nx, y = n ? (p.r - u * nx) / ny : u; if (x < 2 || y < 2 || x > w - 3 || y > h - 3) continue;
        let on = false; for (let o = -1; o <= 1 && !on; o++) on = !!edge[Math.round(y + ny * o) * w + Math.round(x + nx * o)];
        if (!on) continue;
        const d = lightest(x, y, nx, ny) - lightest(x, y, -nx, -ny); if (Math.abs(d) > 18) run[d > 0 ? 0 : 1]++;
      }
      p.step = Math.max(...run);
    }
    peaks[n] = [...new Set([...P.slice(0, 4), ...[...P].sort((a, b) => b.step - a.step).slice(0, keep)])];
  });
  // A sheet that runs out of frame is closed by the frame itself.
  peaks[0].push({ t: 0, r: 1, frame: true }, { t: 0, r: w - 2, frame: true });
  peaks[1].push({ t: Math.PI / 2, r: 1, frame: true }, { t: Math.PI / 2, r: h - 2, frame: true });

  const support = (a, b, line) => {
    if (line.frame) return 0.3;
    const n = Math.max(12, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)), nx = Math.cos(line.t), ny = Math.sin(line.t); let hit = 0;
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n;
      for (let o = -2; o <= 2; o++) {
        const i = Math.round(x + nx * o), j = Math.round(y + ny * o);
        if (i > 0 && j > 0 && i < w - 1 && j < h - 1 && edge[j * w + i] && Math.abs(Math.cos(g.ang[j * w + i] - line.t)) > 0.92) { hit++; break; }
      }
    }
    return hit / (n + 1);
  };
  let best = null;
  const V = peaks[0], H = peaks[1], m = 6;
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) for (let k = 0; k < H.length; k++) for (let l = k + 1; l < H.length; l++) {
    const at = (p, q) => meet(p, q);
    let [L, Rr, Tp, B] = [V[i], V[j], H[k], H[l]];
    const a = at(L, Tp), b = at(Rr, Tp), c = at(Rr, B), d = at(L, B);
    if (!a || !b || !c || !d) continue;
    if ((L.frame ? 1 : 0) + (Rr.frame ? 1 : 0) + (Tp.frame ? 1 : 0) + (B.frame ? 1 : 0) > 2) continue;
    if ([a, b, c, d].some(p => p[0] < -m || p[1] < -m || p[0] > w + m || p[1] > h + m)) continue;
    let q = [a, b, c, d], ln = [Tp, Rr, B, L];
    if (a[0] > b[0]) { q = [q[1], q[0], q[3], q[2]]; ln = [ln[0], ln[3], ln[2], ln[1]]; }
    if (q[0][1] > q[3][1]) { q = [q[3], q[2], q[1], q[0]]; ln = [ln[2], ln[1], ln[0], ln[3]]; }
    const A = area(q) / (w * h), size = 0.5 + 0.5 * Math.sqrt(A); if (A < 0.08 || (best && size * 1.2 <= best.score)) continue;
    let ok = true;
    for (let n = 0; n < 4 && ok; n++) { // convex, corners between 40 and 140 degrees
      const [p, o, r] = [q[(n + 3) % 4], q[n], q[(n + 1) % 4]], ux = p[0] - o[0], uy = p[1] - o[1], vx = r[0] - o[0], vy = r[1] - o[1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      if (lu < w * 0.12 || lv < w * 0.12 || Math.abs((ux * vx + uy * vy) / (lu * lv)) > 0.77 || ux * vy - uy * vx > 0) ok = false;
    }
    if (!ok) continue;
    const s = q.map((p, n) => support(p, q[(n + 1) % 4], ln[n])), mean = (s[0] + s[1] + s[2] + s[3]) / 4, min = Math.min(...s);
    let score = (mean * 0.55 + min * 0.45) * size;
    if (best && score * 1.2 <= best.score) continue;
    // Across a real side the paper gives way to the desk. Around a block of print there is
    // paper on both sides, so the brightest pixels in and out match, and it loses out.
    let inner = 0, outer = 0, flat = 0;
    q.forEach((p, n) => {
      if (ln[n].frame) return;
      const e = q[(n + 1) % 4], len = Math.hypot(e[0] - p[0], e[1] - p[1]), nx = -(e[1] - p[1]) / len, ny = (e[0] - p[0]) / len, a = [], b = [];
      for (let u = 0.1; u < 0.95; u += 0.1) { const x = p[0] + (e[0] - p[0]) * u, y = p[1] + (e[1] - p[1]) * u; a.push(lightest(x, y, nx, ny)); b.push(lightest(x, y, -nx, -ny)); }
      a.sort((x, y) => x - y); b.sort((x, y) => x - y); inner += a[4]; outer += b[4];
      if (Math.abs(a[4] - b[4]) < 18) flat++;
    });
    score *= (1 + 0.2 * Math.min(1, Math.max(0, (inner - outer) / 4 / 80))) * (1 - 0.12 * flat);
    if (!best || score > best.score) best = { quad: q, score };
  }
  if (!best || best.score < 0.42) return null;
  const sx = img.width / w, sy = img.height / h;
  let quad = best.quad.map(([x, y]) => [(x + 0.5) * sx, (y + 0.5) * sy]);
  if (fine && Math.max(img.width, img.height) > 600) quad = refine(img, quad);
  return { quad: quad.map(([x, y]) => [Math.min(img.width, Math.max(0, x)), Math.min(img.height, Math.max(0, y))]), score: best.score };
}

// Second pass at higher resolution: slide each side onto the strongest edge nearby.
function refine(img, quad) {
  const sm = blur(shrink(img, 1200)), k = sm.w / img.width, { w, h, d } = sm, q = quad.map(p => [p[0] * k, p[1] * k]), reach = Math.ceil(Math.max(w, h) / 110);
  const px = (x, y) => { const i = (Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 3; return [d[i], d[i + 1], d[i + 2]]; };
  const lines = q.map((a, i) => {
    const b = q[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, nx = -uy, ny = ux, pts = [];
    for (let s = 0.06; s <= 0.94; s += 0.022) {
      const x = a[0] + ux * len * s, y = a[1] + uy * len * s; let bo = 0, bm = 0;
      for (let o = -reach; o <= reach; o++) { const p = px(x + nx * (o + 1.5), y + ny * (o + 1.5)), r = px(x + nx * (o - 1.5), y + ny * (o - 1.5)), m = Math.max(...p.map((v, c) => Math.abs(v - r[c]))) * (1 - 0.3 * Math.abs(o) / reach); if (m > bm) { bm = m; bo = o; } }
      if (bm > 7) pts.push([s * len, bo]);
    }
    const base = { p: a, u: [ux, uy] };
    if (pts.length < 12) return base;
    const med = pts.map(p => p[1]).sort((x, y) => x - y)[pts.length >> 1];
    let use = pts.filter(p => Math.abs(p[1] - med) <= reach * 0.6), fit = null;
    for (let pass = 0; pass < 3 && use.length >= 8; pass++) {
      const n = use.length, ms = use.reduce((t, p) => t + p[0], 0) / n, mo = use.reduce((t, p) => t + p[1], 0) / n;
      const sl = use.reduce((t, p) => t + (p[0] - ms) * (p[1] - mo), 0) / use.reduce((t, p) => t + (p[0] - ms) ** 2, 0);
      fit = [mo - sl * ms, sl]; use = pts.filter(p => Math.abs(p[1] - fit[0] - fit[1] * p[0]) < (pass ? 1.2 : 2.5));
    }
    if (!fit) return base;
    const at = t => [a[0] + ux * t + nx * (fit[0] + fit[1] * t), a[1] + uy * t + ny * (fit[0] + fit[1] * t)], p = at(0), r = at(len), L = Math.hypot(r[0] - p[0], r[1] - p[1]);
    return { p, u: [(r[0] - p[0]) / L, (r[1] - p[1]) / L] };
  });
  return q.map((_, i) => {
    const m = lines[(i + 3) % 4], n = lines[i], det = m.u[0] * n.u[1] - m.u[1] * n.u[0]; if (Math.abs(det) < 0.2) return quad[i];
    const t = ((n.p[0] - m.p[0]) * n.u[1] - (n.p[1] - m.p[1]) * n.u[0]) / det;
    return [(m.p[0] + m.u[0] * t) / k, (m.p[1] + m.u[1] * t) / k];
  });
}
