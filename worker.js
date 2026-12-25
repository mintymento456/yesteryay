// Looks at photos off the main thread. Everything loads from this site and nothing is sent anywhere.
import * as ort from './vendor/ort.wasm.bundle.min.mjs';
import { makeEncoder } from './words.js';
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
const unit = a => { let s = 0; for (const x of a) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(a, x => x / s); };
const get = async f => { const r = await fetch(new URL('./model/' + f, import.meta.url)); if (!r.ok) throw new Error('Could not load ' + f); return r; };
let vision, text;
const loadVision = () => vision ||= get('vision.onnx').then(r => r.arrayBuffer()).then(b => ort.InferenceSession.create(b, { executionProviders: ['wasm'] }));
const loadText = () => text ||= Promise.all([loadVision().then(() => get('text.onnx')).then(r => r.arrayBuffer()).then(b => ort.InferenceSession.create(b, { executionProviders: ['wasm'] })), get('words.json').then(r => r.json()).then(makeEncoder)]);
const M = [0.48145466, 0.4578275, 0.40821073], S = [0.26862954, 0.26130258, 0.27577711];
async function see(rgba) { const s = await loadVision(); const n = 224 * 224, x = new Float32Array(3 * n); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / 255 - M[c]) / S[c];
  const o = await s.run({ pixel_values: new ort.Tensor('float32', x, [1, 3, 224, 224]) }); return unit(o.image_embeds.data); }
async function read(t) { const [s, enc] = await loadText(); const { ids, mask } = enc(t); const big = a => BigInt64Array.from(a, BigInt);
  const o = await s.run({ input_ids: new ort.Tensor('int64', big(ids), [1, 77]), attention_mask: new ort.Tensor('int64', big(mask), [1, 77]) }); return unit(o.text_embeds.data); }
let queue = Promise.resolve();
self.onmessage = ({ data: { n, kind, body } }) => { queue = queue.then(async () => { try {
  let v; if (kind === 'warm') { await loadVision(); v = true; } else if (kind === 'see') v = await see(body); else { v = []; for (const t of body) v.push(await read(t)); }
  self.postMessage({ n, v }); } catch (e) { if (kind !== 'read') vision = null; else text = null; self.postMessage({ n, error: String(e && e.message || e) }); } }); };
