// Flattening and clean-up. Works on {width, height, data} in RGBA.

// Coefficients taking the unit square to the quad.
export function homography([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / d, h = (dx1 * sy - sx * dy1) / d;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

// True width:height of the sheet, undoing perspective (camera assumed centred on the photo).
export function sheetSize(quad, W, H) {
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const w = (dist(quad[0], quad[1]) + dist(quad[3], quad[2])) / 2, h = (dist(quad[0], quad[3]) + dist(quad[1], quad[2])) / 2;
  let ratio = w / h;
  const s = Math.max(W, H), [a, b, , d, e, , g, k] = homography(quad.map(([x, y]) => [(x - W / 2) / s, (y - H / 2) / s]));
  if (Math.abs(g) > 0.03 && Math.abs(k) > 0.03) { // enough tilt both ways to recover the focal length
    const f2 = -(a * b + d * e) / (g * k);
    if (f2 > 0.25 && f2 < 9) {
      const r = Math.sqrt((a * a / f2 + d * d / f2 + g * g) / (b * b / f2 + e * e / f2 + k * k));
      if (r > ratio * 0.75 && r < ratio * 1.33) ratio = r;
    }
  }
  for (const std of [Math.SQRT2, 11 / 8.5]) { // settle on A4 or Letter when it is clearly one of them
    if (Math.abs(ratio * std - 1) < 0.025) ratio = 1 / std;
    if (Math.abs(ratio / std - 1) < 0.025) ratio = std;
  }
  const px = w * h, hh = Math.sqrt(px / ratio);
  return [hh * ratio, hh];
}

export function flatten(img, quad, { rot = 0, max = 2400 } = {}) {
  let [w, h] = sheetSize(quad, img.width, img.height);
  const s = Math.min(1, max / Math.max(w, h)); w = Math.max(8, Math.round(w * s)); h = Math.max(8, Math.round(h * s));
  const turns = ((rot / 90) % 4 + 4) % 4, OW = turns % 2 ? h : w, OH = turns % 2 ? w : h;
  const [a, b, c, d, e, f, g, k] = homography(quad), src = img.data, W = img.width, H = img.height, out = new Uint8ClampedArray(OW * OH * 4);
  for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
    let u = (x + 0.5) / OW, v = (y + 0.5) / OH;
    if (turns === 1) [u, v] = [v, 1 - u]; else if (turns === 2) [u, v] = [1 - u, 1 - v]; else if (turns === 3) [u, v] = [1 - v, u];
    const z = g * u + k * v + 1, sx = Math.min(W - 1.001, Math.max(0, (a * u + b * v + c) / z - 0.5)), sy = Math.min(H - 1.001, Math.max(0, (d * u + e * v + f) / z - 0.5));
    const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, p = (iy * W + ix) * 4, r = p + W * 4, o = (y * OW + x) * 4;
    for (let n = 0; n < 3; n++) out[o + n] = (src[p + n] * (1 - fx) + src[p + 4 + n] * fx) * (1 - fy) + (src[r + n] * (1 - fx) + src[r + 4 + n] * fx) * fy;
    out[o + 3] = 255;
  }
  return { width: OW, height: OH, data: out };
}

// Paper brightness per tile and channel: a high percentile, with dark tiles
// (pictures, solid headings) filled in from their neighbours.
function paper({ width: W, height: H, data }) {
  const size = Math.max(12, Math.round(Math.min(W, H) / 36)), gw = Math.ceil(W / size), gh = Math.ceil(H / size), g = new Float32Array(gw * gh * 3), hist = new Uint32Array(256), step = Math.max(1, Math.floor(size / 16));
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) for (let c = 0; c < 3; c++) {
    hist.fill(0); let n = 0;
    for (let y = j * size; y < Math.min(H, (j + 1) * size); y += step) for (let x = i * size; x < Math.min(W, (i + 1) * size); x += step) { hist[data[(y * W + x) * 4 + c]]++; n++; }
    let left = n * 0.12, v = 255; while (v > 0 && (left -= hist[v]) > 0) v--;
    g[(j * gw + i) * 3 + c] = v;
  }
  const lum = i => g[i * 3] * 0.3 + g[i * 3 + 1] * 0.59 + g[i * 3 + 2] * 0.11;
  const all = [...Array(gw * gh)].map((_, i) => lum(i)).sort((a, b) => a - b), typical = all[Math.floor(all.length * 0.7)];
  for (let pass = 0; pass < 24; pass++) {
    let changed = false; const next = g.slice();
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const o = j * gw + i, me = lum(o); let bi = -1, bv = me;
      for (let y = Math.max(0, j - 1); y <= Math.min(gh - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(gw - 1, i + 1); x++) { const v = lum(y * gw + x); if (v > bv) { bv = v; bi = y * gw + x; } }
      if (bi >= 0 && me < bv * 0.86 && me < typical * 0.92) { for (let c = 0; c < 3; c++) next[o * 3 + c] = g[bi * 3 + c] * 0.985; changed = true; }
    }
    g.set(next); if (!changed) break;
  }
  const sm = g.slice();
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) for (let c = 0; c < 3; c++) {
    let s = 0, n = 0; for (let y = Math.max(0, j - 1); y <= Math.min(gh - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(gw - 1, i + 1); x++) { s += g[(y * gw + x) * 3 + c]; n++; }
    sm[(j * gw + i) * 3 + c] = Math.max(24, s / n);
  }
  return { size, gw, gh, g: sm };
}

// Brightness and contrast, each -100 to 100.
export function tune(img, { b = 0, c = 0 } = {}) {
  if (!b && !c) return img;
  const k = c >= 0 ? 1 + c / 50 : 1 + c / 130, lut = new Uint8ClampedArray(256), d = img.data;
  for (let i = 0; i < 256; i++) lut[i] = (i - 128) * k + 128 + b * 1.1;
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
  return img;
}
export const FILTERS = ['clean', 'vivid', 'original', 'grey', 'bw'];
export function enhance(img, filter) {
  if (filter === 'original') return img;
  const colour = filter === 'clean' || filter === 'vivid', { width: W, height: H, data } = img, { size, gw, gh, g } = paper(img);
  const curve = new Uint8ClampedArray(1025); // input is value / paper, 1024 = paper white
  for (let i = 0; i <= 1024; i++) {
    const v = i / 1024;
    if (filter === 'bw') { const t = Math.min(1, Math.max(0, (v - 0.66) / 0.14)); curve[i] = 255 * t * t * (3 - 2 * t); } else { const t = Math.min(1, Math.max(0, (v - 0.1) / 0.8)); curve[i] = 255 * t ** 1.15; }
  }
  for (let y = 0; y < H; y++) {
    const gy = Math.min(gh - 1, Math.max(0, (y + 0.5) / size - 0.5)), y0 = gy | 0, y1 = Math.min(gh - 1, y0 + 1), fy = gy - y0;
    for (let x = 0; x < W; x++) {
      const gx = Math.min(gw - 1, Math.max(0, (x + 0.5) / size - 0.5)), x0 = gx | 0, x1 = Math.min(gw - 1, x0 + 1), fx = gx - x0, o = (y * W + x) * 4;
      let l = 0;
      for (let c = 0; c < 3; c++) {
        const b = (g[(y0 * gw + x0) * 3 + c] * (1 - fx) + g[(y0 * gw + x1) * 3 + c] * fx) * (1 - fy) + (g[(y1 * gw + x0) * 3 + c] * (1 - fx) + g[(y1 * gw + x1) * 3 + c] * fx) * fy;
        const v = Math.min(1024, (data[o + c] / b) * 1024);
        if (colour) data[o + c] = curve[v | 0]; else l += v * (c === 1 ? 0.59 : c ? 0.11 : 0.3);
      }
      if (!colour) data[o] = data[o + 1] = data[o + 2] = curve[l | 0];
      else if (filter === 'vivid') { const m = data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11, dark = m < 200 ? 0.88 : 1; for (let c = 0; c < 3; c++) data[o + c] = (m + (data[o + c] - m) * 1.7) * dark; }
    }
  }
  return img;
}
