import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf } from '../src/pdf.js';
import { mergePdfs, pickPages, pageCount, protect, ranges } from '../src/pdfkit.js';
import { zip, unzip, crc32 } from '../src/zip.js';
import { docx, xlsx, table } from '../src/office.js';
import { turnMarks } from '../src/marks.js';
import { tune } from '../src/process.js';

const jpeg = new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64'));
const make = (...words) => buildPdf(words.map(w => ({ jpeg, width: 1000, height: 1400, grey: true, words: [{ text: w, x0: 100, y0: 100, x1: 400, y1: 140 }] })), { title: 'Test' });
const read = async (bytes, password) => {
  const { getDocument, GlobalWorkerOptions } = await import('../vendor/pdf/pdf.js'); GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf/pdf.worker.js', import.meta.url).href; const pdf = await getDocument({ data: bytes.slice(), password, verbosity: 0 }).promise, out = [];
  for (let i = 1; i <= pdf.numPages; i++) out.push((await (await pdf.getPage(i)).getTextContent()).items.map(x => x.str).join('').trim());
  const title = (await pdf.getMetadata()).info.Title; return { out, title };
};

test('merging and picking pages', async () => {
  const m = await mergePdfs([make('one', 'two'), make('three')]); assert.equal(await pageCount(m), 3); assert.deepEqual((await read(m)).out, ['one', 'two', 'three']);
  assert.deepEqual((await read(await pickPages(m, ranges('3, 1', 3)))).out, ['three', 'one']);
  assert.deepEqual(ranges('1-3,5', 5), [0, 1, 2, 4]); assert.deepEqual(ranges('3-1', 3), [2, 1, 0]); assert.equal(ranges('0', 3), null); assert.equal(ranges('2-9', 3), null); assert.equal(ranges('x', 3), null);
});
test('a protected PDF opens only with its password', async () => {
  const p = await protect(make('secret'), 'Kagoj ১২৩'); assert.equal(Buffer.from(p).includes('secret'), false);
  await assert.rejects(read(p), { name: 'PasswordException' }); await assert.rejects(read(p, 'wrong'), { name: 'PasswordException' });
  const r = await read(p, 'Kagoj ১২৩'); assert.deepEqual(r, { out: ['secret'], title: 'Test' });
});
test('zip round trip', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const b = new Blob(await zip([['a.txt', 'hello'], ['নথি/b.bin', new Uint8Array([1, 2, 3])], ['c', new Blob(['blob'])]])), m = await unzip(b);
  assert.deepEqual([...m.keys()], ['a.txt', 'নথি/b.bin', 'c']); assert.equal(await m.get('a.txt').text(), 'hello'); assert.equal(await m.get('c').text(), 'blob');
  await assert.rejects(unzip(new Blob(['no'])));
});
test('words line up into rows and columns', async () => {
  const w = (text, x0, y0, wide = text.length * 10) => ({ text, x0, y0, x1: x0 + wide, y1: y0 + 20 });
  const rows = table([w('Item', 10, 0), w('Price', 200, 1), w('Red', 10, 40), w('pen', 45, 40), w('1,250', 205, 41), w('Ink', 11, 80), w('30.5', 210, 80)]);
  assert.deepEqual(rows, [['Item', 'Price'], ['Red pen', '1,250'], ['Ink', '30.5']]);
  assert.deepEqual(table([w('Item', 10, 0), w('Price', 200, 0), w('Red', 10, 40), w('45', 200, 40), w('Checked by the clerk today', 10, 80)]), [['Item', 'Price'], ['Red', '45'], ['Checked by the clerk today', '']]);
  const x = await unzip(new Blob(await xlsx([rows]))), s = await x.get('xl/worksheets/sheet1.xml').text(); assert.match(s, /<c r="B2"><v>1250<\/v>/); assert.match(s, /Red pen/);
  const d = await unzip(new Blob(await docx(['a & b\nc\n\nd', 'বাংলা']))), t = await d.get('word/document.xml').text(); assert.match(t, /a &amp; b/); assert.match(t, /type="page"/); assert.match(t, /বাংলা/);
});
test('marks follow a turned page', () => {
  let m = [{ k: 'pen', pts: [[0.1, 0.2]] }, { k: 'text', x: 0.3, y: 0.4, r: 0 }], w = 700, h = 1000;
  for (let i = 0; i < 4; i++) { m = turnMarks(m, w, h); [w, h] = [h, w]; }
  assert.ok(Math.abs(m[0].pts[0][0] - 0.1) < 1e-9 && Math.abs(m[0].pts[0][1] - 0.2) < 1e-9); assert.equal(m[1].r, 0); assert.ok(Math.abs(m[1].x - 0.3) < 1e-9);
});
test('brightness and contrast', () => {
  const px = v => ({ width: 1, height: 1, data: new Uint8ClampedArray([v, v, v, 255]) });
  assert.ok(tune(px(100), { b: 50 }).data[0] > 140); assert.ok(tune(px(100), { c: 50 }).data[0] < 80); assert.equal(tune(px(100), {}).data[0], 100);
});
test('several pages share a sheet, and every word stays', async () => {
  const page = (w, wide) => ({ jpeg, width: wide ? 1400 : 1000, height: wide ? 1000 : 1400, grey: true, words: [{ text: w, x0: 100, y0: 100, x1: 400, y1: 140 }] }), five = ['One', 'Two', 'Three', 'Four', 'Five'];
  const { PDFDocument } = await import('../vendor/pdf/pdf-lib.js').then(m => m.PDFDocument ? m : m.default);
  for (const [per, wide, sheets, across] of [[1, false, 5, false], [2, false, 3, true], [2, true, 3, false], [4, false, 2, false], [4, true, 2, true]]) {
    const b = buildPdf(five.map(w => page(w, wide)), { per }), d = await PDFDocument.load(b), s = new TextDecoder('latin1').decode(b);
    assert.equal(d.getPageCount(), sheets, `${per} ${wide}`); const { width, height } = d.getPage(0).getSize(); assert.equal(width > height, per === 1 ? wide : across);
    five.forEach(w => assert.ok(s.includes(`(${w} )`))); assert.equal((s.match(/ Do Q/g) || []).length, 5);
    for (const m of s.matchAll(/q ([\d.]+) 0 0 ([\d.]+) (-?[\d.]+) (-?[\d.]+) cm/g)) { const [w, hh, x, y] = m.slice(1).map(Number); assert.ok(x >= -0.01 && y >= -0.01 && x + w <= width + 0.02 && y + hh <= height + 0.02); }
  }
});
test('a name comes from the first line that reads like a heading', async () => {
  const { suggestName: s } = await import('../src/name.js');
  assert.equal(s('12/03\n\n— Lecture 4: Fourier Series —\nbody'), 'Lecture 4: Fourier Series'); assert.equal(s('|| .\n~~\n42'), ''); assert.equal(s(''), ''); assert.equal(s('পরীক্ষার রুটিন ২০২৬\nx'), 'পরীক্ষার রুটিন ২০২৬');
  assert.ok(s('This is a very long first line that keeps going well past the limit for names here').length <= 60); assert.equal(s('info@site.com\nInvoice for March'), 'Invoice for March');
});
