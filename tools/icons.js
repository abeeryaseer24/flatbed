// Renders the app icons: node tools/icons.js
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

function shade(x, y) { // a sheet on the cutting mat, held by four corner marks
  const grid = (v, n, w) => { const f = (v * n) % 1; return f < w || f > 1 - w; };
  let c = grid(x, 8, 0.018) || grid(y, 8, 0.018) ? [70, 118, 94] : [43, 95, 82];
  const L = 0.27, R = 0.73, T = 0.19, B = 0.81;
  if (x > L + 0.012 && x < R + 0.018 && y > T + 0.02 && y < B + 0.028) c = [24, 58, 49];
  if (x > L && x < R && y > T && y < B) { c = [253, 253, 251]; for (const [r, w] of [[0.32, 0.6], [0.42, 0.64], [0.5, 0.62], [0.58, 0.64], [0.66, 0.5]]) if (y > r && y < r + 0.026 && x > 0.36 && x < w) c = [74, 86, 81]; }
  const m = 0.045, a = 0.13, t = 0.034, l = L - m, rr = R + m, tt = T - m, b = B + m;
  const inX = (x > l && x < l + a) || (x < rr && x > rr - a), inY = (y > tt && y < tt + a) || (y < b && y > b - a);
  if (inX && ((y > tt && y < tt + t) || (y < b && y > b - t)) || inY && ((x > l && x < l + t) || (x < rr && x > rr - t))) c = [244, 211, 94];
  return c;
}
function png(size, f, ss = 4) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = [0, 0, 0];
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) f((x + (i + 0.5) / ss) / size, (y + (j + 0.5) / ss) / size).forEach((v, k) => { s[k] += v; });
    s.forEach((v, k) => { raw[y * (size * 3 + 1) + 1 + x * 3 + k] = Math.round(v / ss / ss); });
  }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc32(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size); head.writeUInt32BE(size, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
for (const s of [180, 192, 512]) writeFileSync(new URL(`../icons/${s}.png`, import.meta.url), png(s, shade));
