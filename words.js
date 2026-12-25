// Turns typed words into the numbers the text model reads (CLIP byte-pair encoding).
const bytes = (() => { const b = []; for (let i = 33; i < 127; i++) b.push(i); for (let i = 161; i < 173; i++) b.push(i); for (let i = 174; i < 256; i++) b.push(i); const m = {}; b.forEach(x => m[x] = String.fromCharCode(x)); let n = 0; for (let i = 0; i < 256; i++) if (!(i in m)) m[i] = String.fromCharCode(256 + n++); return m; })();
export function makeEncoder({ vocab, merges }) {
  const rank = new Map(merges.map((m, i) => [m, i]));
  const bpe = word => { let w = [...word]; w[w.length - 1] += '</w>';
    for (;;) { let best = Infinity, at = -1; for (let i = 0; i < w.length - 1; i++) { const r = rank.get(w[i] + ' ' + w[i + 1]); if (r !== undefined && r < best) { best = r; at = i; } } if (at < 0) return w; const a = w[at], b = w[at + 1], out = []; for (let i = 0; i < w.length; i++) { if (w[i] === a && w[i + 1] === b) { out.push(a + b); i++; } else out.push(w[i]); } w = out; } };
  return text => { const ids = [49406]; const re = /'s|'t|'re|'ve|'m|'ll|'d|\p{L}+|\p{N}|[^\s\p{L}\p{N}]+/gu;
    for (const t of text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase().match(re) || []) for (const p of bpe([...new TextEncoder().encode(t)].map(b => bytes[b]).join(''))) ids.push(vocab[p] ?? 49407);
    const n = Math.min(ids.length, 76); const out = ids.slice(0, n); out.push(49407); const mask = out.map(() => 1); while (out.length < 77) { out.push(49407); mask.push(0); } return { ids: out, mask }; };
}
