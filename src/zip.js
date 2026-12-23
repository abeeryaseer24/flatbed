// Plain (uncompressed) zip files, for Office exports and backups.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
export function crc32(b) { let c = ~0; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
const enc = new TextEncoder(), dec = new TextDecoder();
const head = (sig, fields) => { const n = fields.reduce((s, [w]) => s + w, 4), v = new DataView(new ArrayBuffer(n)); v.setUint32(0, sig, true); let o = 4; for (const [w, x] of fields) { if (w === 2) v.setUint16(o, x, true); else v.setUint32(o, x, true); o += w; } return new Uint8Array(v.buffer); };
// files: async or plain iterable of [name, string | Uint8Array | Blob]. Resolves to blob parts.
export async function zip(files) {
  const parts = [], central = []; let at = 0, count = 0;
  for await (const [name, body] of files) {
    const bytes = typeof body === 'string' ? enc.encode(body) : body instanceof Uint8Array ? body : new Uint8Array(await body.arrayBuffer()), n = enc.encode(name), crc = crc32(bytes);
    const common = [[2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, bytes.length], [4, bytes.length], [2, n.length], [2, 0]], local = head(0x04034b50, [[2, 20], ...common]);
    parts.push(local, n, body instanceof Uint8Array || typeof body === 'string' ? bytes : body);
    central.push(head(0x02014b50, [[2, 20], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), n);
    at += local.length + n.length + bytes.length; count++;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  return [...parts, ...central, head(0x06054b50, [[2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0]])];
}
// Reads a zip made above. Resolves to a Map of name -> Blob slice.
export async function unzip(blob) {
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 22)).arrayBuffer());
  if (blob.size < 22 || tail.getUint32(0, true) !== 0x06054b50) throw new Error('Not a zip');
  const size = tail.getUint32(12, true), start = tail.getUint32(16, true), v = new DataView(await blob.slice(start, start + size).arrayBuffer()), out = new Map();
  for (let o = 0; o < size;) {
    if (v.getUint32(o, true) !== 0x02014b50 || v.getUint16(o + 10, true)) throw new Error('Damaged zip');
    const len = v.getUint32(o + 24, true), n = v.getUint16(o + 28, true), at = v.getUint32(o + 42, true), name = dec.decode(new Uint8Array(v.buffer, o + 46, n));
    out.set(name, blob.slice(at + 30 + n, at + 30 + n + len)); o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
  return out;
}
