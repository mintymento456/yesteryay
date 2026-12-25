import { pick, splitNotes, ALL_PROMPTS } from './picker.js';
import { takenAt, study, finish } from './photos.js';
const $ = id => document.getElementById(id); const COUNT = 13;
const show = s => { document.body.dataset.screen = s; for (const id of ['setup', 'work', 'result']) $(id).hidden = id !== s; document.querySelector('meta[name=theme-color]').content = s === 'result' ? '#ffffff' : '#FFC83D'; scrollTo(0, 0); };
let phrases = []; let all = [], byId = new Map(), prompts = null, res = null, tiles = [], shape = 'post', degraded = false, skipped = 0, run = 0;
const made = new Map();

// The model runs in a worker. Every call gets an answer, an error, or a timeout, so the page never hangs.
let W, seq = 0; const waiting = new Map();
function start() { W = new Worker('worker.js', { type: 'module' }); W.onmessage = ({ data: { n, v, error } }) => { const p = waiting.get(n); if (!p) return; waiting.delete(n); clearTimeout(p.timer); error ? p.no(new Error(error)) : p.ok(v); }; W.onerror = () => { for (const p of waiting.values()) { clearTimeout(p.timer); p.no(new Error('worker stopped')); } waiting.clear(); }; }
const ask = (kind, body, ms) => new Promise((ok, no) => { try { if (!W) start(); const n = ++seq; waiting.set(n, { ok, no, timer: setTimeout(() => { waiting.delete(n); no(new Error('too slow')); }, ms) }); W.postMessage({ n, kind, body }); } catch (e) { no(e); } });
let warm; const warmUp = () => warm ||= Promise.all([ask('warm', null, 120000), fetch('model/prompts.json').then(r => r.json()).then(p => prompts = p)]);
addEventListener('pointerdown', () => warmUp().catch(() => { warm = null; }), { once: true });

// Setup
const remember = () => { try { localStorage.yesteryay = JSON.stringify({ name: $('name').value, from: $('from').value, to: $('to').value, notes: $('notes').value }); } catch {} };
try { const o = JSON.parse(localStorage.yesteryay || '{}'); for (const k in o) if ($(k)) $(k).value = o[k]; } catch {}
const day = v => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
function tip() { const f = $('from').value; $('tip').textContent = f ? `Next, tap Photo Library, search for “${day(f).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}” then slide your finger across the trip to select it. A big batch can take a minute to load.` : 'Next, tap Photo Library and slide your finger across your photos to select lots at once. A big batch can take a minute to load.'; }
for (const id of ['name', 'from', 'to', 'notes']) $(id).addEventListener('input', () => { remember(); if (id === 'from' && $('from').value && !$('to').value) $('to').min = $('from').value; tip(); }); tip();
const blank = () => { for (const id of ['from', 'to']) $(id).parentElement.classList.toggle('blank', !$(id).value); }; blank(); for (const id of ['from', 'to']) { $(id).addEventListener('input', blank); $(id).addEventListener('change', blank); $(id).addEventListener('click', () => { try { $(id).showPicker(); } catch {} }); }
$('form').addEventListener('submit', e => e.preventDefault());
$('choose').onclick = () => { if (res && $('choose').dataset.redo) { redo(); return; } $('files').value = ''; $('files').click(); };
$('files').onchange = () => { const f = [...$('files').files]; if (f.length) develop(f); };

function inDates(list) { const f = $('from').value, t = $('to').value; if (!f && !t) return list; let a = f ? day(f).getTime() : -Infinity, b = t ? day(t).getTime() + 864e5 : Infinity; if (f && t && a >= b) return list; const keep = list.filter(p => !p.sure || (p.t >= a && p.t < b + 6 * 36e5)); return keep.length ? keep : list; }

async function develop(files) {
  const me = ++run; show('work'); $('prints').textContent = ''; $('fill').style.width = '0'; $('count').textContent = 'Checking dates'; for (const p of all) URL.revokeObjectURL(p.thumb); all = []; made.clear(); degraded = false; skipped = 0; res = null;
  let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  const list = []; for (let i = 0; i < files.length; i += 16) list.push(...await Promise.all(files.slice(i, i + 16).map(async file => ({ file, ...await takenAt(file) }))));
  const use = inDates(list).sort((a, b) => a.t - b.t); let modelOk = true; try { $('count').textContent = 'Getting ready'; await warmUp(); } catch { warm = null; modelOk = false; }
  let last = null, shown = 0, pending = null; const saving = new Set();
  const print = (it, i) => { if (me !== run || performance.now() - shown < 900) return; shown = performance.now(); const im = new Image(); im.src = it.thumb; im.alt = ''; im.style.setProperty('--r', (i * 37 % 13 - 6) + 'deg'); $('prints').append(im); while ($('prints').children.length > 4) $('prints').firstChild.remove(); };
  for (let i = 0; i < use.length; i++) { if (me !== run) return; const p = use[i]; let s; try { s = await study(p.file); } catch { skipped++; continue; }
    const it = { id: 'p' + i, file: p.file, t: p.t, thumb: '', sharp: s.sharp, bright: s.bright, wide: s.wide, rough: rough(s.rgba) };
    saving.add(s.saved.then(u => { it.thumb = u; print(it, i); }, () => { it.broken = true; }).finally(() => saving.delete(s.saved)) && s.saved); if (saving.size > 8) await Promise.race(saving).catch(() => {});
    if (pending) await pending;                      // one photo in the model while the next is being read
    if (last && it.t - last.t < 15000 && diff(it.rough, last.rough) < 0.02) { const src = last; pending = Promise.resolve().then(() => { it.emb = src.emb; }); }
    else if (modelOk) pending = ask('see', s.rgba, 30000).then(v => { it.emb = v; }, () => { modelOk = false; });
    all.push(it); last = it; $('count').textContent = `${i + 1} of ${use.length}`; $('fill').style.width = (i + 1) / use.length * 100 + '%'; }
  if (pending) await pending; while (saving.size) await Promise.allSettled([...saving]).then(() => new Promise(r => setTimeout(r)));
  skipped += all.filter(p => p.broken).length; all = all.filter(p => !p.broken); lock?.release?.().catch(() => {}); if (me !== run) return;
  if (!all.length) { show('setup'); $('tip').textContent = 'None of those photos could be opened. Choose JPEG or PNG photos, or open this page on your iPhone.'; return; }
  degraded = !modelOk || all.some(p => !p.emb); byId = new Map(all.map(p => [p.id, p])); await choose();
}
function rough(rgba) { const v = new Float32Array(192); for (let y = 0; y < 224; y++) for (let x = 0; x < 224; x++) { const c = ((y / 28 | 0) * 8 + (x / 28 | 0)) * 3, i = (y * 224 + x) * 4; v[c] += rgba[i]; v[c + 1] += rgba[i + 1]; v[c + 2] += rgba[i + 2]; } for (let i = 0; i < 192; i++) v[i] /= 784 * 255; return v; }
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const unit = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n); };

async function choose() {
  let stories = []; phrases = splitNotes($('notes').value);
  if (!degraded && phrases.length) { $('count').textContent = 'Matching what happened'; try { stories = await ask('read', phrases, 60000); } catch {} }
  let ph = all, pr = prompts; if (degraded) { ph = all.map(p => ({ ...p, emb: unit(p.rough) })); pr = Object.fromEntries(ALL_PROMPTS.map(k => [k, new Float32Array(192)])); }
  res = pick(ph, pr, stories, { count: Math.min(COUNT, Math.max(5, Math.ceil(ph.length / 2))) }); tiles = res.picks.map(p => ({ id: p.id, scene: p.scene, on: true, story: p.why.sure ? phrases[p.why.note] : undefined })); render(); show('result');
}
async function redo() { delete $('choose').dataset.redo; $('choose').textContent = 'Choose photos'; show('work'); $('prints').textContent = ''; $('fill').style.width = '100%'; await choose(); }

// Results
const on = () => tiles.filter(t => t.on);
function render() {
  $('title').textContent = $('name').value.trim() || 'Your trip';
  $('sub').textContent = `${tiles.length} picks from ${all.length} photos. Tap one to leave it out.` + (skipped ? ` ${skipped} could not be opened.` : '') + (degraded ? ' The photo matcher did not load, so these are based on sharpness and time only.' : '');
  let n = 0; $('picks').replaceChildren(...tiles.map((t, i) => { const el = tile(t.id, t.on, () => { t.on = !t.on; render(); }, t.on ? `Photo ${n + 1}, included. Leave it out` : 'Left out. Put it back'); if (t.on) { const b = document.createElement('b'); b.className = 'num'; b.textContent = ++n; el.append(b); if (t.story) { const w = document.createElement('span'); w.className = 'story'; w.textContent = t.story; el.append(w); } }
    const others = (res.scenes[t.scene] || []); if (t.on && others.length > 1) { const s = document.createElement('button'); s.type = 'button'; s.className = 'swap'; s.setAttribute('aria-label', 'Swap for another photo of this moment'); const sp = document.createElement('span'); sp.textContent = 'Swap'; s.append(sp); s.onclick = () => { t.id = others[(others.indexOf(t.id) + 1) % others.length]; render(); }; el.append(s); } return el; }));
  const have = new Set(tiles.map(t => t.id)); const more = res.more.filter(id => !have.has(id)); $('moresec').hidden = !more.length;
  $('more').replaceChildren(...more.map(id => tile(id, true, () => { const scene = Object.keys(res.scenes).find(k => res.scenes[k].includes(id)); const at = tiles.findIndex((x, i) => i > 0 && byId.get(x.id).t > byId.get(id).t); tiles.splice(at < 0 ? tiles.length : at, 0, { id, scene, on: true }); render(); }, 'Add this photo')));
  prepare(); }
function tile(id, lit, tap, label) { const d = document.createElement('div'); d.className = 'tile' + (lit ? '' : ' off'); const b = document.createElement('button'); b.type = 'button'; b.className = 'face'; b.setAttribute('aria-label', label); b.onclick = tap; const im = new Image(); im.src = byId.get(id).thumb; im.alt = ''; im.loading = 'lazy'; b.append(im); d.append(b); return d; }

// Finished photos are drawn ahead of time: iOS only opens the save sheet if it happens right after the tap.
let turn = 0; const key = t => shape + t.id;
async function prepare() { const me = ++turn; const want = on(); label();
  for (const t of want) { if (me !== turn) return; if (!made.has(key(t))) { const k = key(t); try { made.set(k, await finish(byId.get(t.id).file, shape)); } catch { t.on = false; if (me === turn) { render(); $('note').textContent = 'One photo could not be saved, so it was left out.'; } return; } if (me === turn) label(); } } }
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function label() { const w = on(), r = w.filter(t => made.has(key(t))).length, s = $('save'); s.disabled = !w.length || r < w.length; s.textContent = !w.length ? 'No photos chosen' : r < w.length ? `Preparing ${r}/${w.length}` : `Save ${w.length} photo${w.length > 1 ? 's' : ''}`;
  $('note').textContent = !w.length ? 'Tap a photo above to include it.' : isIOS ? `Then tap “Save ${w.length} Image${w.length > 1 ? 's' : ''}”. They become the newest photos in your camera roll.` : 'They download in order, ready to post.'; }
$('save').onclick = async () => { const files = on().map((t, i) => new File([made.get(key(t))], `yesteryay-${String(i + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg', lastModified: Date.now() + i }));
  if (isIOS && navigator.canShare?.({ files })) { try { await navigator.share({ files }); done(); } catch (e) { if (e.name !== 'AbortError') $('note').textContent = 'The save sheet did not open. Tap Save again.'; } return; }
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); await new Promise(r => setTimeout(r, 250)); } done(); };
function done() { if (!isIOS) { $('note').textContent = 'Downloaded. They are in your downloads folder, numbered in order.'; return; } $('note').textContent = shape === 'story' ? 'Done. Open Instagram, start a story, and pick your newest photos.' : 'Done. Open Instagram, start a post, and pick your newest photos.'; }
for (const b of $('shape').children) b.onclick = () => { shape = b.dataset.shape; for (const x of $('shape').children) x.setAttribute('aria-pressed', x === b); for (const k of [...made.keys()]) if (!k.startsWith(shape)) made.delete(k); prepare(); };
$('edit').onclick = () => { show('setup'); $('choose').dataset.redo = '1'; $('choose').textContent = 'Pick again'; $('notes').focus(); };
$('again').onclick = () => { delete $('choose').dataset.redo; $('choose').textContent = 'Choose photos'; for (const id of ['name', 'from', 'to', 'notes']) $(id).value = ''; remember(); tip(); blank(); show('setup'); };
