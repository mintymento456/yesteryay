// Inside the iPhone app, photos come straight from the photo library. On the website this file does nothing.
const port = globalThis.webkit?.messageHandlers?.yesteryay;
export const inApp = !!port;
const call = (kind, body = {}) => port.postMessage({ kind, ...body });
export const busy = on => { if (inApp) call('busy', { on }).catch(() => {}); };
export const openSettings = () => call('settings');
export const openInstagram = () => call('instagram');

// A date typed as "June 4" means June 4 where the trip was, not where the phone is now. The app sends each photo's
// rough time zone when it has a location; photos without one borrow it from the nearest photo that does.
const HOUR = 36e5;
export function tripTime(list) {
  const known = list.filter(p => p.zone !== null && p.zone !== undefined).sort((a, b) => a.t - b.t); let k = 0;
  return [...list].sort((a, b) => a.t - b.t).map(p => { let zone = p.zone;
    if (zone === null || zone === undefined) { while (k + 1 < known.length && Math.abs(known[k + 1].t - p.t) <= Math.abs(known[k].t - p.t)) k++; const near = known[k]; zone = near && Math.abs(near.t - p.t) < 24 * HOUR ? near.zone : null; }
    const t = zone === null ? p.t : p.t + zone * HOUR + new Date(p.t).getTimezoneOffset() * 6e4; return { ...p, t, sure: true }; });
}
export async function library(from, to) { // from and to are the first and last moment wanted, in ms
  const r = await call('list', { from: from - 26 * HOUR, to: to + 26 * HOUR });
  return { access: r.access, photos: tripTime(r.photos || []).filter(p => p.t >= from && p.t < to) };
}
export async function photo(id, px) { const r = await fetch(`photo?id=${encodeURIComponent(id)}&px=${px}`); if (!r.ok) throw new Error('Could not open the photo'); return r.blob(); }
const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
export async function saveAll(blobs, step) { for (let i = 0; i < blobs.length; i++) { step(i + 1); await call('save', { data: await base64(blobs[i]) }); } }
