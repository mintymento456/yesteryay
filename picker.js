// YesterYAY picker. Pure functions, no network and no DOM, so the same code runs in the page and in tests.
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

// People ramble, dictate and paste. Break it into pieces, drop the filler, and keep the words you could see in a photo.
const FILLER = new Set(`a an the this that these those there here it its i im ive we our us you your he she they them his her their my me mine who which what when where why how
is are was were be been being am do does did done have has had having get gets got getting go goes going gone went come came coming take took see saw seen look looked want wanted would could should can will just like really very so such too also then than
and but or if because as at by for from in into of off on onto out over to up down with without about after before during again back around all some any many much few lot lots bunch couple every each both one two three time times
great good amazing awesome beautiful fun nice best iconic crazy insane insanely lit cool perfect incredible breathtaking gorgeous favorite favourite lol lmao haha literally basically actually maybe probably definitely think thought know guess kind sort thing things stuff part parts way
yes yeah no not dont didnt wasnt okay ok please context trip vacation holiday weekend week day days year years last next first ended end start started made make making gave give giving let lets put picking hanging hung hang chilling chill chilled vibes vibe energy having include included photo photos picture pictures pic pics highlight highlights friends' ahead result whatever even still ever never always super pretty totally spent stayed stay lost barely dumb theyre youre were weve whos thats theres id ill hes shes got`.split(/\s+/));
// On their own these say too little to find a photo.
const VAGUE = new Set('friend friends boy boys girl girls guy guys people person team everyone event events night morning afternoon evening city town place places work home family'.split(' '));
// A capital letter alone is usually a name, which a photo can't be matched to, unless it is one of these.
const SEEABLE = new Set(`beach pizza pasta food dinner lunch breakfast brunch dessert gelato coffee wine beer beers drinks cocktails cocktail spritz boat boats yacht ferry sailing swimming pool ocean sea lake river waterfall mountain mountains hike hiking skiing snow sunset sunrise wedding ceremony reception bride groom dancing dance party club bar bars pub concert festival museum art castle church ruins temple market shopping hotel villa airport lounge plane flight train car bus bikes biking scooter vespa football soccer basketball golf tennis stadium game match karaoke fireworks campfire camping safari desert jungle garden flowers dog dogs cat cats horses fishing surfing snorkeling diving kayak kayaking casino cigar cigars cigarettes smoking birthday cake graduation christmas halloween view views skyline street architecture sushi tacos ramen burgers barbecue bbq seafood oysters selfie selfies speech dress tuxedo suits`.split(/\s+/));
const clean = w => w.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}-]/gu, '');
export function splitNotes(text) {
  const out = [], seen = new Set(); const t = (text || '').replace(/https?:\/\/\S+/g, ' ').replace(/<[^>]*>/g, ' ').replace(/lm+f*a+o+/gi, ' ');
  for (const part of t.split(/[.\n;:,!?()•*]+|\s[-–—]\s|\b(?:and|but|then|also|so|which|where|because|before|after|while|plus)\b/i)) {
    let words = part.trim().split(/\s+/).filter(Boolean); if (!words.length) continue;
    const cap = w => /^\p{Lu}/u.test(w || '') && !SEEABLE.has(clean(w)) && !FILLER.has(clean(w));
    words = words.filter((w, i) => !(cap(w) && /['’]s$/.test(w)) && !(i === 0 && cap(w) && words.length > 1 && !/^\p{Lu}/u.test(words[1]) && !/(an|ish|ese|ench|eek|utch|ai)$/i.test(w)));
    const keep = words.filter(w => { const c = clean(w); return c.length > 1 && !FILLER.has(c); });
    if (keep.length === 1 && (cap(keep[0]) || VAGUE.has(clean(keep[0])))) continue;
    if (!keep.length || keep.length > 9) { if (keep.length > 9) for (let i = 0; i < keep.length; i += 5) add(keep.slice(i, i + 5)); continue; } add(keep); }
  function add(k) { const v = k.join(' ').replace(/[^\p{L}\p{N}' -]/gu, ''); const key = v.toLowerCase(); if (v.length > 2 && !seen.has(key)) { seen.add(key); out.push(v); } }
  return out.slice(0, 60);
}

export const asPrompt = phrase => 'a photo of ' + phrase;
// Room for everything you typed plus a few extras. Instagram takes 20 at most.
export const countFor = (photos, notes) => Math.min(20, Math.max(5, Math.ceil(photos / 2)), Math.max(13, notes + 4));

export function pick(photos, prompts, notes = [], opt = {}) {
  const o = { count: 13, gapMin: 12, burst: 0.25, same: 0.80, wShots: 0.45, wKind: 0.5, wNote: 1.1, wQual: 0.35, wJunk: 0.6, dup: 1.2, soft: 1.6, sharpNear: 0.4, found: 2, cover: 0.85, share: 0.85, wBase: 0.5, moreSame: 0.88, sure: 2.5, ease: 0.15, kindRepeat: 0.35, timeRepeat: 0.5, ...opt };
  const P = [...photos].sort((a, b) => a.t - b.t); const n = P.length; if (!n) return { picks: [], scenes: {}, more: [], covered: {}, soft: [] };
  // z-scores per phrase, so a phrase that likes every photo does not win
  const score = {}; for (const k in prompts) score[k] = zs(P.map(p => dot(p.emb, prompts[k])));
  const kindZ = {}; for (const k in KINDS) kindZ[k] = P.map((_, i) => Math.max(...KINDS[k].map(x => score[x][i])));
  const junk = P.map((_, i) => Math.max(...JUNK.map(x => score[x][i])));
  const sharpZ = zs(P.map(p => Math.log(1 + p.sharp)));
  const kind = P.map((_, i) => Object.keys(KINDS).reduce((b, k) => kindZ[k][i] > kindZ[b][i] ? k : b, 'food'));
  // scenes: neighbours in time that look alike
  const scene = []; let s = 0;
  P.forEach((p, i) => { if (i) { const gap = (p.t - P[i - 1].t) / 6e4; const sim = Math.max(dot(p.emb, P[i - 1].emb), i > 1 ? dot(p.emb, P[i - 2].emb) : 0); if (gap > o.gapMin || (gap > o.burst && sim < o.same)) s++; } scene.push(s); });
  const size = {}; scene.forEach(x => size[x] = (size[x] || 0) + 1);
  // blurry next to a sharper shot of the same moment: use the sharper one
  const top = {}; P.forEach((p, i) => { top[scene[i]] = Math.max(top[scene[i]] || 0, p.sharp); });
  const soft = P.map((p, i) => p.sharp < o.sharpNear * top[scene[i]] ? o.soft : 0);
  const noteZ = notes.map(v => zs(P.map(p => dot(p.emb, v))));
  const base = P.map((p, i) => {
    const q = Math.max(-1.5, Math.min(1, sharpZ[i])) - (p.bright < 0.12 ? 1 : 0);
    return o.wShots * Math.log2(1 + size[scene[i]]) + o.wKind * Math.min(2.5, kindZ[kind[i]][i]) + o.wQual * q - o.wJunk * Math.max(0, junk[i] - 0.5) - soft[i];
  });
  const chosen = [], why = {}, covered = {}; // covered: which photo shows which typed moment
  const penalty = i => { let x = 0; for (const j of chosen) {
    if (scene[i] === scene[j]) return 99;
    x = Math.max(x, o.dup * Math.max(0, dot(P[i].emb, P[j].emb) - 0.6) / 0.4 + (Math.abs(P[i].t - P[j].t) < 20 * 6e4 ? o.timeRepeat : 0)); }
    return x + o.kindRepeat * chosen.filter(j => kind[j] === kind[i]).length; };
  const take = (f, reason, ease = 1) => { let b = -1, bs = -Infinity; for (let i = 0; i < n; i++) { if (chosen.includes(i)) continue; const pen = penalty(i); if (pen >= 99) continue; const v = f(i) - pen * ease; if (v > bs) { bs = v; b = i; } } if (b >= 0) { chosen.push(b); why[P[b].id] = reason; } };
  // stories first, but only when a photo stands out for that story
  const order = noteZ.map((z, k) => [Math.max(...z), k]).sort((a, b) => b[0] - a[0]);
  for (const [m, k] of order) { if (chosen.length >= Math.ceil(o.count * o.share) || m < o.found) break; { const j = chosen.find(j => noteZ[k][j] > o.cover * m); if (j !== undefined) { if (noteZ[k][j] >= o.sure) covered[k] = P[j].id; continue; } } take(i => o.wNote * noteZ[k][i] + o.wBase * (base[i] - soft[i]), { note: k }, o.ease); { const j = chosen[chosen.length - 1]; if (why[P[j].id]?.note === k && noteZ[k][j] >= o.sure) { why[P[j].id].sure = true; covered[k] = P[j].id; } } }
  while (chosen.length < Math.min(o.count, n)) { const before = chosen.length; take(i => base[i], { kind: true }); if (chosen.length === before) break; }
  const picks = chosen.map(i => ({ id: P[i].id, t: P[i].t, kind: kind[i], scene: scene[i], score: base[i], why: why[P[i].id] }));
  const alts = {}; P.forEach((p, i) => { (alts[scene[i]] ||= []).push([base[i], p.id]); }); for (const k in alts) alts[k] = alts[k].sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const used = new Set(picks.map(p => p.scene)); const seen = [];
  const more = Object.keys(alts).filter(k => !used.has(+k)).map(k => alts[k][0]).map(id => P.findIndex(p => p.id === id)).sort((a, b) => base[b] - base[a])
    .filter(i => { if (seen.some(j => dot(P[i].emb, P[j].emb) > o.moreSame)) return false; seen.push(i); return true; }).slice(0, 36).map(i => P[i].id);
  return { picks: arrange(picks), scenes: alts, more, covered, soft: P.filter((_, i) => soft[i]).map(p => p.id) };
}

// The photos closest to one phrase, as different shots. The first guess is often wrong, but the right one is usually in the first nine.
export function closest(photos, v, n = 9) {
  const out = []; for (const [, p] of photos.map(p => [dot(p.emb, v), p]).sort((a, b) => b[0] - a[0])) {
    const at = out.findIndex(q => dot(q.emb, p.emb) > 0.88); if (at >= 0) { if (p.sharp > 2.5 * out[at].sharp) out[at] = p; continue; }
    if (out.length < n) out.push(p); }
  return out.map(p => p.id);
}

// Best people photo first, then the trip in time order.
export function arrange(picks) {
  const byT = [...picks].sort((a, b) => a.t - b.t); const lead = byT.filter(p => ['couple', 'group', 'solo'].includes(p.kind)).sort((a, b) => b.score - a.score)[0];
  return lead ? [lead, ...byT.filter(p => p !== lead)] : byT;
}
