// Reading photos in, and drawing finished ones out.
export function dateIn(bytes) { // camera dates look like 2026:06:04 15:24:11; the earliest one is when it was taken
  const s = new TextDecoder('latin1').decode(bytes); let best = null;
  for (const m of s.matchAll(/(19|20)(\d\d):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/g)) { const [y, mo, d, h, mi, se] = m[0].split(/[: ]/).map(Number); if (mo < 1 || mo > 12 || d < 1 || d > 31) continue; const t = new Date(y, mo - 1, d, h, mi, se).getTime(); if (t < Date.now() + 864e5 && (best === null || t < best)) best = t; }
  return best; }
export async function takenAt(file) { try { const t = dateIn(new Uint8Array(await file.slice(0, 262144).arrayBuffer())); if (t) return { t, sure: true }; } catch {} return { t: file.lastModified || Date.now(), sure: false }; }
export async function openImage(file) { const url = URL.createObjectURL(file); const img = new Image(); img.decoding = 'async'; img.src = url; try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw e; } return { img, w: img.naturalWidth, h: img.naturalHeight, close() { URL.revokeObjectURL(url); img.src = ''; } }; }
// Offscreen where possible: Chrome delays canvas.toBlob until the page is idle, which made each photo take most of a second.
const OFF = (() => { try { return !!new OffscreenCanvas(1, 1).getContext('2d') && !!OffscreenCanvas.prototype.convertToBlob; } catch { return false; } })();
const canvas = (w, h) => { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); return OFF ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }); };
const ctxOf = (c, read) => { const x = c.getContext('2d', { willReadFrequently: !!read }); x.imageSmoothingQuality = 'high'; return x; };
const jpeg = (c, q) => OFF ? c.convertToBlob({ type: 'image/jpeg', quality: q }) : new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Could not draw the photo')), 'image/jpeg', q));
export async function study(file) {
  const im = await openImage(file); try {
    const k = Math.min(1, 560 / Math.min(im.w, im.h)); const th = canvas(im.w * k, im.h * k); ctxOf(th).drawImage(im.img, 0, 0, th.width, th.height);
    const side = Math.min(th.width, th.height), sq = canvas(224, 224), sx = ctxOf(sq, true); sx.drawImage(th, (th.width - side) / 2, (th.height - side) / 2, side, side, 0, 0, 224, 224); const rgba = sx.getImageData(0, 0, 224, 224).data;
    const g = 256 / Math.max(th.width, th.height), gc = canvas(th.width * g, th.height * g), gx = ctxOf(gc, true); gx.drawImage(th, 0, 0, gc.width, gc.height); const d = gx.getImageData(0, 0, gc.width, gc.height).data, w = gc.width, h = gc.height, L = new Float32Array(w * h);
    for (let i = 0; i < L.length; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    let s = 0, l = 0, l2 = 0, n = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, v = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]; s += L[i]; l += v; l2 += v * v; n++; }
    const saved = jpeg(th, 0.8).then(b => { th.width = th.height = 0; return URL.createObjectURL(b); }); sq.width = sq.height = gc.width = gc.height = 0;
    return { saved, rgba, sharp: l2 / n - (l / n) ** 2, bright: s / n / 255, wide: im.w > im.h };
  } finally { im.close(); } }
// Post: the whole photo, up to 2160 px. Story: a 1080 x 1920 page with the whole photo on a soft blur of itself.
// Drawing a fresh copy also drops the location, and makes it land as the newest photo in the camera roll.
export async function finish(file, shape) {
  const im = await openImage(file); try { let c;
    if (shape === 'story') { c = canvas(1080, 1920); const x = ctxOf(c), r = im.w / im.h;
      if (r <= 0.6) { const k = Math.max(1080 / im.w, 1920 / im.h); x.drawImage(im.img, (1080 - im.w * k) / 2, (1920 - im.h * k) / 2, im.w * k, im.h * k); }
      else { const small = canvas(18, 32), sx = ctxOf(small), k = Math.max(18 / im.w, 32 / im.h); sx.drawImage(im.img, (18 - im.w * k) / 2, (32 - im.h * k) / 2, im.w * k, im.h * k); x.drawImage(small, 0, 0, 1080, 1920); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(0, 0, 1080, 1920); const f = Math.min(1080 / im.w, 1920 / im.h); x.drawImage(im.img, (1080 - im.w * f) / 2, (1920 - im.h * f) / 2, im.w * f, im.h * f); } }
    else { const k = Math.min(1, 2160 / Math.max(im.w, im.h)); c = canvas(im.w * k, im.h * k); ctxOf(c).drawImage(im.img, 0, 0, c.width, c.height); }
    const b = await jpeg(c, 0.92); c.width = c.height = 0; return b;
  } finally { im.close(); } }
