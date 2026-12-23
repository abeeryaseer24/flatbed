// A document name taken from its own text: the first line that reads like a heading.
export function suggestName(text) {
  for (const raw of (text || '').split('\n').slice(0, 14)) {
    const s = raw.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{M}\p{N})]+$/gu, '').trim(), letters = (s.match(/[\p{L}\p{M}]/gu) || []).length;
    if (letters < 5 || letters / s.length < 0.6 || !/[\p{L}\p{M}]{3}/u.test(s) || /@|www\.|https?:/i.test(s)) continue;
    if (s.length <= 60) return s; const cut = s.slice(0, 60); return cut.slice(0, cut.lastIndexOf(' ') > 25 ? cut.lastIndexOf(' ') : 60);
  }
  return '';
}
