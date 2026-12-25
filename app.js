import { pick, splitNotes, asPrompt, countFor, closest, ALL_PROMPTS } from './picker.js?v=2';
import { takenAt, study, finish } from './photos.js?v=2';
import { inApp, busy, library, photo, saveAll, openSettings, openInstagram } from './native.js';
const $ = id => document.getElementById(id); 
const show = s => { document.body.dataset.screen = s; for (const id of ['setup', 'work', 'result']) $(id).hidden = id !== s; document.querySelector('meta[name=theme-color]').content = s === 'result' ? '#ffffff' : '#FFC83D'; scrollTo(0, 0); };
let phrases = [], stories = [], passed = new Set(); let all = [], byId = new Map(), prompts = null, res = null, tiles = [], shape = 'post', degraded = false, skipped = 0, run = 0, limited = false;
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
function tip() { if (inApp) { $('tip').textContent = 'YesterYAY! finds every photo from those days for you.'; return; } const f = $('from').value; $('tip').textContent = f ? `Next, tap Photo Library, search for “${day(f).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}” then slide your finger across the trip to select it. A big batch can take a minute to load.` : 'Next, tap Photo Library and slide your finger across your photos to select lots at once. A big batch can take a minute to load.'; }
for (const id of ['name', 'from', 'to', 'notes']) $(id).addEventListener('input', () => { remember(); if (id === 'from' && $('from').value && !$('to').value) $('to').min = $('from').value; tip(); }); tip();
const blank = () => { for (const id of ['from', 'to']) $(id).parentElement.classList.toggle('blank', !$(id).value); }; blank(); for (const id of ['from', 'to']) { $(id).addEventListener('input', blank); $(id).addEventListener('change', blank); $(id).addEventListener('click', () => { try { $(id).showPicker(); } catch {} }); }
$('form').addEventListener('submit', e => e.preventDefault());
const FIND = inApp ? 'Find my photos' : 'Choose photos'; $('choose').textContent = FIND; $('allow').onclick = openSettings;
let searched = ''; const dates = () => $('from').value + ' ' + $('to').value;
$('choose').onclick = () => { if (res && $('choose').dataset.redo && (!inApp || searched === dates())) { redo(); return; } if (inApp) { search(); return; } $('files').value = ''; $('files').click(); };
$('files').onchange = () => { const f = [...$('files').files]; if (f.length) develop(f); };

// In the iPhone app: ask for the library, then take everything from the trip's days (up to 6 am after the last night)
let looking = false;
async function search() { if (looking) return; let a = $('from').value, b = $('to').value; const say = (x, settings) => { $('tip').textContent = x; $('allow').hidden = !settings; $('tip').scrollIntoView({ block: 'center' }); };
  if (!a && !b) { say('Pick the first and last day of the trip, so it knows which photos to look at.'); return; } a ||= b; b ||= a; if (day(b) < day(a)) { say('The last day is before the first day.'); return; }
  looking = true; $('choose').disabled = true; $('allow').hidden = true;
  try { const end = day(b); end.setDate(end.getDate() + 1); const got = await library(day(a).getTime(), end.getTime() + 6 * 36e5);
    if (got.access === 'denied') { say('YesterYAY! needs to see your photos to pick from them. In Settings, tap Photos, then Full Access.', true); return; }
    if (!got.photos.length) { say(got.access === 'limited' ? 'You gave access to only some photos, and none are from those days. In Settings, tap Photos, then Full Access.' : 'There are no photos on this phone from those days. Check the dates.', got.access === 'limited'); return; }
    limited = got.access === 'limited'; searched = dates(); delete $('choose').dataset.redo; $('choose').textContent = FIND; tip(); await develop(got.photos);
  } catch { say('Your photos could not be read. Try again.'); show('setup'); } finally { looking = false; $('choose').disabled = false; } }
const open = (p, px) => p.file ? p.file : photo(p.lib, px); // a File on the website, a fresh copy from the library in the app

function inDates(list) { const f = $('from').value, t = $('to').value; if (!f && !t) return list; let a = f ? day(f).getTime() : -Infinity, b = t ? day(t).getTime() + 864e5 : Infinity; if (f && t && a >= b) return list; const keep = list.filter(p => !p.sure || (p.t >= a && p.t < b + 6 * 36e5)); return keep.length ? keep : list; }

async function develop(files) {
  const me = ++run; show('work'); $('prints').textContent = ''; $('fill').style.width = '0'; $('count').textContent = 'Checking dates'; for (const p of all) URL.revokeObjectURL(p.thumb); all = []; made.clear(); degraded = false; skipped = 0; res = null;
  busy(true); let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  const list = inApp ? files : []; if (!inApp) for (let i = 0; i < files.length; i += 16) list.push(...await Promise.all(files.slice(i, i + 16).map(async file => ({ file, ...await takenAt(file) }))));
  const use = (inApp ? list : inDates(list)).sort((a, b) => a.t - b.t); let modelOk = true; try { $('count').textContent = 'Getting ready'; await warmUp(); } catch { warm = null; modelOk = false; }
  const began = performance.now(); let last = null, shown = 0, pending = null; const saving = new Set();
  const print = (it, i) => { if (me !== run || performance.now() - shown < 900) return; shown = performance.now(); const im = new Image(); im.src = it.thumb; im.alt = ''; im.style.setProperty('--r', (i * 37 % 13 - 6) + 'deg'); $('prints').append(im); while ($('prints').children.length > 4) $('prints').firstChild.remove(); };
  for (let i = 0; i < use.length; i++) { if (me !== run) return; const p = use[i]; let s; try { s = await study(p.file || await photo(p.id, 1000)); } catch { skipped++; continue; }
    const it = { id: 'p' + i, file: p.file, lib: p.id, t: p.t, thumb: '', sharp: s.sharp, bright: s.bright, wide: s.wide, rough: rough(s.rgba) };
    saving.add(s.saved.then(u => { it.thumb = u; print(it, i); }, () => { it.broken = true; }).finally(() => saving.delete(s.saved)) && s.saved); if (saving.size > 8) await Promise.race(saving).catch(() => {});
    if (pending) await pending;                      // one photo in the model while the next is being read
    if (last && it.t - last.t < 15000 && diff(it.rough, last.rough) < 0.02) { const src = last; pending = Promise.resolve().then(() => { it.emb = src.emb; }); }
    else if (modelOk) pending = ask('see', s.rgba, 30000).then(v => { it.emb = v; }, () => { modelOk = false; });
    all.push(it); last = it; $('count').textContent = `${i + 1} of ${use.length}` + left(performance.now() - began, i + 1, use.length); $('fill').style.width = (i + 1) / use.length * 100 + '%'; }
  if (pending) await pending; while (saving.size) await Promise.allSettled([...saving]).then(() => new Promise(r => setTimeout(r)));
  skipped += all.filter(p => p.broken).length; all = all.filter(p => !p.broken); busy(false); lock?.release?.().catch(() => {}); if (me !== run) return;
  if (!all.length) { show('setup'); $('tip').textContent = inApp ? 'None of those photos could be opened. If they are in iCloud, check your connection and try again.' : 'None of those photos could be opened. Choose JPEG or PNG photos, or open this page on your iPhone.'; return; }
  degraded = !modelOk || all.some(p => !p.emb); byId = new Map(all.map(p => [p.id, p])); await choose();
}
const left = (ms, n, of) => { const s = ms / n * (of - n) / 1000; return n < 15 || s < 15 ? '' : s < 50 ? ', less than a minute left' : `, about ${Math.ceil(s / 60)} minute${s > 60 ? 's' : ''} left`; };
function rough(rgba) { const v = new Float32Array(192); for (let y = 0; y < 224; y++) for (let x = 0; x < 224; x++) { const c = ((y / 28 | 0) * 8 + (x / 28 | 0)) * 3, i = (y * 224 + x) * 4; v[c] += rgba[i]; v[c + 1] += rgba[i + 1]; v[c + 2] += rgba[i + 2]; } for (let i = 0; i < 192; i++) v[i] /= 784 * 255; return v; }
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const unit = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n); };

async function choose() {
  stories = []; passed = new Set(); phrases = splitNotes($('notes').value);
  if (!degraded && phrases.length) { $('count').textContent = 'Matching what happened'; try { stories = await ask('read', phrases.map(asPrompt), 60000); } catch {} }
  let ph = all, pr = prompts; if (degraded) { ph = all.map(p => ({ ...p, emb: unit(p.rough) })); pr = Object.fromEntries(ALL_PROMPTS.map(k => [k, new Float32Array(192)])); }
  res = pick(ph, pr, stories, { count: countFor(ph.length, stories.length) }); tiles = res.picks.map(p => ({ id: p.id, scene: p.scene, on: true, says: Object.keys(res.covered).filter(k => res.covered[k] === p.id).map(Number) })); render(); show('result');
}
async function redo() { delete $('choose').dataset.redo; $('choose').textContent = FIND; show('work'); $('prints').textContent = ''; $('fill').style.width = '100%'; await choose(); }

// Results
const on = () => tiles.filter(t => t.on);
function render() {
  $('title').textContent = $('name').value.trim() || 'Your trip';
  $('sub').textContent = `${tiles.length} pick${tiles.length > 1 ? 's' : ''} from ${all.length} photo${all.length > 1 ? 's' : ''}. Tap one to see it bigger, swap it or move it.` + (skipped ? ` ${skipped} could not be opened.` : '') + (limited ? ' You gave access to only some photos, so others from the trip are missing.' : '') + (degraded ? ' The photo matcher did not load, so these are based on sharpness and time only.' : '');
  const missing = stories.map((_, k) => k).filter(k => !passed.has(k) && !on().some(t => t.says.includes(k))); $('missing').hidden = !missing.length;
  $('chips').replaceChildren(...missing.map(k => { const b = document.createElement('button'); b.type = 'button'; b.textContent = phrases[k]; b.onclick = () => openFind(phrases[k], stories[k], k); return b; }));
  let n = 0; $('picks').replaceChildren(...tiles.map(t => { const el = tile(t.id, t.on, () => openView(t), t.on ? `Photo ${n + 1}. Open it` : 'Left out. Open it'); if (t.on) { const b = document.createElement('b'); b.className = 'num'; b.textContent = ++n; el.append(b); if (t.says.length) { const w = document.createElement('span'); w.className = 'story'; w.textContent = phrases[t.says[0]]; el.append(w); } }
    const x = document.createElement('button'); x.type = 'button'; x.className = 'x' + (t.on ? '' : ' back'); x.setAttribute('aria-label', t.on ? `Leave out photo ${n}` : 'Put this photo back'); x.append(document.createElement('span')); x.onclick = () => { t.on = !t.on; render(); }; el.append(x);
    if (t.on && shots(t).length > 1) { const s = document.createElement('button'); s.type = 'button'; s.className = 'swap'; s.setAttribute('aria-label', 'Swap for another shot of this moment'); const sp = document.createElement('span'); sp.textContent = 'Swap'; s.append(sp); s.onclick = () => openView(t); el.append(s); } return el; }));
  const have = new Set(tiles.map(t => t.id)); const more = res.more.filter(id => !have.has(id)); $('moresec').hidden = all.length <= tiles.length; $('search').hidden = degraded;
  $('more').replaceChildren(...more.map(id => tile(id, true, () => { add(id); render(); }, 'Add this photo')));
  prepare(); }
function tile(id, lit, tap, label) { const d = document.createElement('div'); d.className = 'tile' + (lit ? '' : ' off'); const b = document.createElement('button'); b.type = 'button'; b.className = 'face'; b.setAttribute('aria-label', label); b.onclick = tap; const im = new Image(); im.src = byId.get(id).thumb; im.alt = ''; im.loading = 'lazy'; b.append(im); d.append(b); return d; }

// Other shots of the same moment, without ones already used in another spot
const shots = t => (res.scenes[t.scene] || []).filter(id => id === t.id || !tiles.some(x => x.id === id));
function add(id, k) { let t = tiles.find(x => x.id === id);
  if (t) t.on = true; else { t = { id, scene: Object.keys(res.scenes).find(s => res.scenes[s].includes(id)), on: true, says: [] }; const at = tiles.findIndex((x, i) => i > 0 && byId.get(x.id).t > byId.get(id).t); tiles.splice(at < 0 ? tiles.length : at, 0, t); }
  if (k !== undefined && !t.says.includes(k)) t.says.unshift(k); }

// One photo, large
let viewing = null, bigUrl = '';
function openView(t) { viewing = t; drawView(); if (!$('view').open) $('view').showModal(); }
function drawView() { const t = viewing, id = t.id, big = $('big'); if (big.dataset.id !== id) { big.dataset.id = id; big.src = byId.get(id).thumb; Promise.resolve(open(byId.get(id), 2160)).then(async f => { const url = URL.createObjectURL(f), im = new Image(); im.src = url; try { await im.decode(); } catch { URL.revokeObjectURL(url); return; } if (big.dataset.id !== id) { URL.revokeObjectURL(url); return; } URL.revokeObjectURL(bigUrl); bigUrl = url; big.src = url; }).catch(() => {}); }
  const s = shots(t); $('strip').hidden = s.length < 2; $('strip').replaceChildren(...(s.length < 2 ? [] : s.map((x, i) => { const el = tile(x, true, () => { t.id = x; drawView(); render(); }, `Use shot ${i + 1}`); if (x === id) { el.classList.add('chosen'); el.firstChild.setAttribute('aria-pressed', 'true'); } return el; })));
  const w = on(), i = w.indexOf(t); $('earlier').disabled = $('first').disabled = i <= 0; $('later').disabled = i < 0 || i === w.length - 1; $('drop').textContent = t.on ? 'Leave out' : 'Put back'; }
function move(to) { const t = viewing, w = on(), other = w[to]; if (!other || other === t) return; const later = w.indexOf(t) < to; tiles.splice(tiles.indexOf(t), 1); tiles.splice(tiles.indexOf(other) + (later ? 1 : 0), 0, t); render(); drawView(); }
$('earlier').onclick = () => move(on().indexOf(viewing) - 1); $('later').onclick = () => move(on().indexOf(viewing) + 1); $('first').onclick = () => move(0);
$('drop').onclick = () => { viewing.on = !viewing.on; render(); if (viewing.on) drawView(); else $('view').close(); };
$('closeview').onclick = () => $('view').close(); $('view').addEventListener('close', () => { URL.revokeObjectURL(bigUrl); bigUrl = ''; delete $('big').dataset.id; $('big').removeAttribute('src'); });
for (const id of ['view', 'find']) $(id).addEventListener('click', e => { if (e.target === $(id)) $(id).close(); });

// The closest photos to something typed
let finding;
function openFind(words, v, k) { finding = k; const soft = new Set(res.soft); $('findtitle').textContent = `Closest to “${words}”`; $('findhint').textContent = 'Tap the right one to add it.'; $('closefind').textContent = k === undefined ? 'Close' : 'None of these';
  $('found').replaceChildren(...closest(all.filter(p => !soft.has(p.id)), v).map(id => { const used = on().findIndex(t => t.id === id); const el = tile(id, true, () => { add(id, k); $('find').close(); render(); }, used < 0 ? 'Add this photo' : `Already photo ${used + 1}`); if (used >= 0) { const b = document.createElement('b'); b.className = 'num'; b.textContent = used + 1; el.append(b); } return el; }));
  if (!$('find').open) $('find').showModal(); $('find').scrollTop = 0; }
$('closefind').onclick = () => { if (finding !== undefined) { passed.add(finding); render(); } $('find').close(); };
$('search').onsubmit = async e => { e.preventDefault(); const q = $('query').value.trim(); if (!q) return; const b = $('search').querySelector('button'); b.disabled = true; b.textContent = 'Looking'; $('query').blur();
  try { const [v] = await ask('read', [asPrompt(q)], 60000); openFind(q, v); } catch { $('note').textContent = 'Search did not load. Check your connection and try again.'; } finally { b.disabled = false; b.textContent = 'Find'; } };

// Finished photos are drawn ahead of time: iOS only opens the save sheet if it happens right after the tap.
let turn = 0; const key = t => shape + t.id;
async function prepare() { $('insta').hidden = true; const me = ++turn; const want = on(); label();
  for (const t of want) { if (me !== turn) return; if (!made.has(key(t))) { const k = key(t); try { made.set(k, await finish(await open(byId.get(t.id), 2160), shape)); } catch { t.on = false; if (me === turn) { render(); $('note').textContent = 'One photo could not be saved, so it was left out.'; } return; } if (me === turn) label(); } } }
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function label() { const w = on(), r = w.filter(t => made.has(key(t))).length, s = $('save'); s.disabled = !w.length || r < w.length; s.textContent = !w.length ? 'No photos chosen' : r < w.length ? `Preparing ${r}/${w.length}` : `Save ${w.length} photo${w.length > 1 ? 's' : ''}`;
  $('note').textContent = !w.length ? 'Tap a photo above to include it.' : shape === 'post' && w.length > 20 ? `Instagram takes 20 photos in one post. You have ${w.length}.` : inApp ? 'They become the newest photos in your camera roll.' : isIOS ? `Then tap “Save ${w.length} Image${w.length > 1 ? 's' : ''}”. They become the newest photos in your camera roll.` : 'They download in order, ready to post.'; }
async function saveInApp() { const blobs = on().map(t => made.get(key(t))), s = $('save'); s.disabled = true; busy(true);
  try { await saveAll(blobs, i => { s.textContent = `Saving ${i}/${blobs.length}`; }); label(); done(); } catch { label(); $('note').textContent = 'Not every photo was saved. Check that your phone has space, then tap Save again.'; } finally { busy(false); } }
$('insta').onclick = openInstagram;
$('save').onclick = async () => { if (inApp) { saveInApp(); return; } const files = on().map((t, i) => new File([made.get(key(t))], `yesteryay-${String(i + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg', lastModified: Date.now() + i }));
  if (isIOS && navigator.canShare?.({ files })) { try { await navigator.share({ files }); done(); } catch (e) { if (e.name !== 'AbortError') $('note').textContent = 'The save sheet did not open. Tap Save again.'; } return; }
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); await new Promise(r => setTimeout(r, 250)); } done(); };
function done() { if (inApp) { $('insta').hidden = false; $('note').textContent = `Saved in order. Start a ${shape} in Instagram and pick your newest photos.`; return; } if (!isIOS) { $('note').textContent = 'Downloaded. They are in your downloads folder, numbered in order.'; return; } $('note').textContent = shape === 'story' ? 'Done. Open Instagram, start a story, and pick your newest photos.' : 'Done. Open Instagram, start a post, and pick your newest photos.'; }
for (const b of $('shape').children) b.onclick = () => { shape = b.dataset.shape; for (const x of $('shape').children) x.setAttribute('aria-pressed', x === b); for (const k of [...made.keys()]) if (!k.startsWith(shape)) made.delete(k); prepare(); };
$('edit').onclick = () => { show('setup'); $('choose').dataset.redo = '1'; $('choose').textContent = 'Pick again'; $('notes').focus(); };
$('again').onclick = () => { delete $('choose').dataset.redo; $('choose').textContent = FIND; for (const id of ['name', 'from', 'to', 'notes']) $(id).value = ''; remember(); tip(); blank(); show('setup'); };
