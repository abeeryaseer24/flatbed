import test from 'node:test';
import assert from 'node:assert/strict';
import { detect } from '../src/detect.js';
import { flatten, enhance, sheetSize } from '../src/process.js';
import { buildPdf } from '../src/pdf.js';

let seed = 5; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
// Draws a sheet with lines of "text" on a textured desk, lit unevenly.
function photo(W, H, quad, { desk = [96, 74, 58], sheet = [238, 236, 230], noise = 10, shadow = 0.35, grain = 0.12 } = {}) {
  const data = new Uint8ClampedArray(W * H * 4), side = (x, y, a, b) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inside = quad.every((a, i) => side(x, y, a, quad[(i + 1) % 4]) > 0), light = 1 - shadow * (x / W) * (y / H), o = (y * W + x) * 4;
    let c = inside ? sheet : desk.map(v => v * (1 + grain * Math.sin(y / 9 + Math.sin(x / 70) * 3)));
    if (inside) { const d = quad.map((a, i) => { const b = quad[(i + 1) % 4]; return side(x, y, a, b) / Math.hypot(b[0] - a[0], b[1] - a[1]); }), m = Math.min(...d); if (m > W * 0.05 && y % 28 < 9 && (x * 7 + (y / 28 | 0) * 53) % 90 < 70) c = [40, 40, 48]; }
    for (let k = 0; k < 3; k++) data[o + k] = c[k] * light + (rnd() - 0.5) * noise;
    data[o + 3] = 255;
  }
  return { width: W, height: H, data };
}
const worst = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));

test('finds sheets at different angles and lighting', () => {
  const cases = [
    [[180, 120], [960, 150], [1010, 1420], [130, 1380]], [[300, 200], [900, 320], [760, 1300], [120, 1150]], [[90, 90], [1110, 70], [1120, 1520], [70, 1500]],
  ];
  for (const q of cases) for (const o of [{}, { desk: [205, 200, 192], grain: 0.03 }, { desk: [188, 176, 160] }, { desk: [40, 44, 52], noise: 24 }]) {
    const r = detect(photo(1200, 1600, q, o)); assert.ok(r, `nothing found for ${JSON.stringify([q, o])}`);
    assert.ok(worst(r.quad, q) < 9, `off by ${worst(r.quad, q).toFixed(1)}px for ${JSON.stringify([q, o])}`);
  }
});
test('reports nothing on a bare desk', () => {
  const far = [[-9, -9], [-8, -9], [-8, -8], [-9, -8]];
  assert.equal(detect(photo(800, 600, far)), null);
});
test('flattening restores the true proportions', () => {
  // An A4 sheet seen by a tilted camera with focal length 1.2 x the long side.
  const W = 1200, H = 1600, f = 1.2 * H, ax = 0.35, ay = 0.25;
  const q = [[-105, -148.5], [105, -148.5], [105, 148.5], [-105, 148.5]].map(([x, y]) => {
    const y1 = y * Math.cos(ax), z1 = y * Math.sin(ax), x2 = x * Math.cos(ay) + z1 * Math.sin(ay), z2 = -x * Math.sin(ay) + z1 * Math.cos(ay) + 420; return [W / 2 + (f * x2) / z2, H / 2 + (f * y1) / z2];
  });
  const [w, h] = sheetSize(q, W, H); assert.ok(Math.abs(h / w - Math.SQRT2) < 0.02, `ratio ${h / w}`);
});
test('rotation turns clockwise', () => {
  const img = { width: 40, height: 60, data: new Uint8ClampedArray(9600).fill(255) };
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) img.data.set([255, 0, 0, 255], (y * 40 + x) * 4); // red top-left
  const full = [[0, 0], [40, 0], [40, 60], [0, 60]], r = flatten(img, full, { rot: 90 });
  assert.deepEqual([r.width, r.height], [60, 40]);
  assert.equal(r.data[(3 * 60 + 56) * 4 + 1], 0, 'red should now be top right');
});
test('clean-up whitens shaded paper and keeps ink dark', () => {
  const q = [[0, 0], [600, 0], [600, 800], [0, 800]];
  for (const f of ['clean', 'grey', 'bw']) {
    const img = photo(600, 800, [[-5, -5], [605, -5], [605, 805], [-5, 805]], { shadow: 0.6 }), ink = [], paper = [];
    const r = enhance(flatten(img, q), f);
    for (let y = 60; y < 740; y += 3) for (let x = 60; x < 540; x += 3) (img.data[(y * 600 + x) * 4 + 1] < 60 * (1 - 0.6 * x / 600 * y / 800) ? ink : paper).push([x, y]);
    const mean = l => l.reduce((s, [x, y]) => s + r.data[(Math.min(r.height - 1, Math.round(y * r.height / 800)) * r.width + Math.min(r.width - 1, Math.round(x * r.width / 600))) * 4 + 1], 0) / l.length;
    assert.ok(mean(paper) > 238, `${f} paper ${mean(paper)}`); assert.ok(mean(ink) < 70, `${f} ink ${mean(ink)}`);
  }
});
test('pdf structure is sound', () => {
  const jpeg = new Uint8Array([255, 216, 255, 217]), b = buildPdf([{ jpeg, width: 1000, height: 1414, words: [{ text: 'Hello (world)', x0: 10, y0: 10, x1: 200, y1: 40 }] }, { jpeg, width: 1414, height: 1000 }], { title: 'Notes' });
  const s = Buffer.from(b).toString('latin1'), x = Number(/startxref\n(\d+)/.exec(s)[1]);
  assert.equal(s.slice(x, x + 4), 'xref');
  [...s.slice(x).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(s.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
  assert.ok(s.includes('Hello \\(world\\)')); assert.match(s, /MediaBox \[0 0 841.89 595.28\]/);
});
test('detection is quick enough for a live camera', () => {
  const img = photo(640, 480, [[120, 40], [500, 50], [520, 440], [100, 430]]); detect(img, { fine: false });
  const t = performance.now(); for (let i = 0; i < 10; i++) detect(img, { fine: false });
  assert.ok((performance.now() - t) / 10 < 120);
});
