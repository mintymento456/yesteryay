// Yesteryay picker. Pure functions, no network and no DOM, so the same code runs in the page and in tests.
// photo: {id, t (ms), emb (unit vector), sharp, bright}   prompts: {name: unit vector}
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export const KINDS = {
  food: ['a plate of food at a restaurant', 'a pizza'],
  drinks: ['a glass of wine or a cocktail', 'people cheering with drinks'],
  group: ['a group of friends posing together', 'a selfie'],
  couple: ['a couple posing together', 'a bride and groom at a wedding'],
  solo: ['a portrait of one person'],
  view: ['a scenic view of the coast and sea', 'a city landmark or building', 'a night view of city lights'],
  party: ['people dancing at a party'],
  detail: ['an artistic detail photo', 'a funny candid photo'],
};
export const JUNK = ['a photo of a document, screen or receipt', 'a photo of the floor or a pocket', 'a blurry photo', 'a dark badly lit photo', 'a billboard advertisement'];
export const ALL_PROMPTS = [...Object.values(KINDS).flat(), ...JUNK, 'a photo'];

const stats = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; const s = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) || 1; return [m, s]; };
const zs = a => { const [m, s] = stats(a); return a.map(x => (x - m) / s); };

// Split what the person typed into separate stories.
export function splitNotes(text) {
  return (text || '').split(/[.\n;,!?]+|\band then\b|\bthen\b/i).map(s => s.trim()).filter(s => s.split(/\s+/).length >= 2 || s.length > 4).slice(0, 14);
}

export function pick(photos, prompts, notes = [], opt = {}) {
  const o = { count: 13, gapMin: 12, same: 0.80, wShots: 0.45, wKind: 0.5, wNote: 1.1, wQual: 0.35, wJunk: 0.6, dup: 1.2, kindRepeat: 0.35, timeRepeat: 0.5, ...opt };
  const P = [...photos].sort((a, b) => a.t - b.t); const n = P.length; if (!n) return { picks: [], scenes: {}, more: [] };
  // z-scores per phrase, so a phrase that likes every photo does not win
  const score = {}; for (const k in prompts) score[k] = zs(P.map(p => dot(p.emb, prompts[k])));
  const kindZ = {}; for (const k in KINDS) kindZ[k] = P.map((_, i) => Math.max(...KINDS[k].map(x => score[x][i])));
  const junk = P.map((_, i) => Math.max(...JUNK.map(x => score[x][i])));
  const sharpZ = zs(P.map(p => Math.log(1 + p.sharp)));
  const kind = P.map((_, i) => Object.keys(KINDS).reduce((b, k) => kindZ[k][i] > kindZ[b][i] ? k : b, 'food'));
  // scenes: neighbours in time that look alike
  const scene = []; let s = 0;
  P.forEach((p, i) => { if (i) { const gap = (p.t - P[i - 1].t) / 6e4; const sim = Math.max(dot(p.emb, P[i - 1].emb), i > 1 ? dot(p.emb, P[i - 2].emb) : 0); if (gap > o.gapMin || sim < o.same) s++; } scene.push(s); });
  const size = {}; scene.forEach(x => size[x] = (size[x] || 0) + 1);
  const noteZ = notes.map(v => zs(P.map(p => dot(p.emb, v))));
  const base = P.map((p, i) => {
    const q = Math.max(-1.5, Math.min(1, sharpZ[i])) - (p.bright < 0.12 ? 1 : 0);
    return o.wShots * Math.log2(1 + size[scene[i]]) + o.wKind * Math.min(2.5, kindZ[kind[i]][i]) + o.wQual * q - o.wJunk * Math.max(0, junk[i] - 0.5);
  });
  const chosen = []; const why = {};
  const penalty = i => { let x = 0; for (const j of chosen) {
    if (scene[i] === scene[j]) return 99;
    x = Math.max(x, o.dup * Math.max(0, dot(P[i].emb, P[j].emb) - 0.6) / 0.4 + (Math.abs(P[i].t - P[j].t) < 20 * 6e4 ? o.timeRepeat : 0)); }
    return x + o.kindRepeat * chosen.filter(j => kind[j] === kind[i]).length; };
  const take = (f, reason) => { let b = -1, bs = -Infinity; for (let i = 0; i < n; i++) { if (chosen.includes(i)) continue; const pen = penalty(i); if (pen >= 99) continue; const v = f(i) - pen; if (v > bs) { bs = v; b = i; } } if (b >= 0) { chosen.push(b); why[P[b].id] = reason; } };
  // stories first, but only when a photo stands out for that story
  const order = noteZ.map((z, k) => [Math.max(...z), k]).sort((a, b) => b[0] - a[0]);
  for (const [m, k] of order) { if (chosen.length >= Math.ceil(o.count * 0.7) || m < 2) break; take(i => o.wNote * noteZ[k][i] + 0.5 * base[i], { note: k }); }
  while (chosen.length < Math.min(o.count, n)) { const before = chosen.length; take(i => base[i], { kind: true }); if (chosen.length === before) break; }
  const picks = chosen.map(i => ({ id: P[i].id, t: P[i].t, kind: kind[i], scene: scene[i], score: base[i], why: why[P[i].id] }));
  const alts = {}; P.forEach((p, i) => { (alts[scene[i]] ||= []).push([base[i], p.id]); }); for (const k in alts) alts[k] = alts[k].sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const used = new Set(picks.map(p => p.scene)); const seen = [];
  const more = Object.keys(alts).filter(k => !used.has(+k)).map(k => alts[k][0]).map(id => P.findIndex(p => p.id === id)).sort((a, b) => base[b] - base[a])
    .filter(i => { if (seen.some(j => dot(P[i].emb, P[j].emb) > 0.93)) return false; seen.push(i); return true; }).slice(0, 36).map(i => P[i].id);
  return { picks: arrange(picks), scenes: alts, more };
}

// Best people photo first, then the trip in time order.
export function arrange(picks) {
  const byT = [...picks].sort((a, b) => a.t - b.t); const lead = byT.filter(p => ['couple', 'group', 'solo'].includes(p.kind)).sort((a, b) => b.score - a.score)[0];
  return lead ? [lead, ...byT.filter(p => p !== lead)] : byT;
}
