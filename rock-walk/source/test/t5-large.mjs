// Large-scene walk: many copies of the two scans along a 200 m lane, camera walks the lane (eye 1.7 m) with close-ups.
// env: SRC core.js, SCENE scene.bin, D = distinct variants per scan (byte-identical copies that are fetched, decoded and stored
// separately, standing in for different scans of the same size), W, H, TAU, OUT json
import fs from 'node:fs';
import sharp from 'sharp';
import { create, globals } from 'webgpu';
const core = await import(process.env.SRC || '/home/user/work/site/src/core.js');
const { BlockStore, loadScene, World, Renderer, Textures, cameraMatrices } = core;
Object.assign(globalThis, globals);
const gpu = create([]); const adapter = await gpu.requestAdapter(); const device = await adapter.requestDevice({ requiredFeatures: adapter.features.has('texture-compression-bc') ? ['texture-compression-bc'] : [] });
let gpuErr = 0; device.addEventListener('uncapturederror', (e) => { if (gpuErr++ < 5) console.log('GPU ERROR:', e.error.message.slice(0, 300)); });
const bin = fs.readFileSync(process.env.SCENE || '/home/user/work/site/data3/scene.bin');
const BLOCK = 65536, NB = Math.ceil(bin.length / BLOCK), SHIFT = Math.ceil(NB / 256) * 256, D = +(process.env.D || 1);
let fetches = 0;
const fetchFn = async (url) => { const m = /b\/(\d+)\.bin/.exec(url); const b = +m[1] % SHIFT; fetches++; return new Response(bin.subarray(b * BLOCK, Math.min((b + 1) * BLOCK, bin.length)), { status: 200 }); };
const store = new BlockStore({ base: 'mem://', bin: true, noRange: true, fileBlocks: 1, maxInFlight: 16, fetchFn });
const scene = await loadScene(store);
// ---- variants: clone each scan D times with shifted file offsets (so nothing is shared between variants)
const base = scene.assets.slice(), assets = [];
for (let v = 0; v < D; v++) for (const A of base) {
  if (v === 0) { assets.push(A); continue; }
  const sh = v * SHIFT * BLOCK, n = A.n;
  const C = Object.assign({}, A, { index: assets.length, name: A.name + '#' + v,
    offset: Float64Array.from(A.offset, (x) => x + sh), poff: Float64Array.from(A.poff, (x) => x + sh),
    state: new Uint8Array(n), wantFrame: new Int32Array(n).fill(-1), wantPrio: new Float32Array(n), vbuf: new Array(n), ibuf: new Array(n), raw: new Array(n),
    mt: new Uint8Array(n), plist: new Array(n), loaded: 0, gpuBytes: 0, payloadBytes: 0 });
  assets.push(C);
}
scene.assets = assets; store.setFileSize(D * SHIFT * BLOCK);
// ---- layout: lane along +x at z = 0, rocks in 8 rows either side
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const yOf = [], modelMat = (p, r, s) => { const c = Math.cos(r), sn = Math.sin(r); return new Float32Array([c * s, 0, -sn * s, 0, 0, s, 0, 0, sn * s, 0, c * s, 0, p[0], p[1], p[2], 1]); };
for (const it of scene.meta.instances) if (yOf[it.asset] === undefined) yOf[it.asset] = it.pos[1];
const insts = []; const ROWS = [-19, -14, -9, -4, 4, 9, 14, 19];
for (let x = 0; x <= 195; x += 5) for (const z of ROWS) {
  const kind = rnd() < 0.4 ? 0 : 1, v = Math.floor(rnd() * D), ai = v * base.length + kind, A = assets[ai];
  const pos = [x + (rnd() - 0.5) * 2, yOf[kind], z + (rnd() - 0.5) * 1.5], rot = rnd() * 6.283;
  insts.push({ index: insts.length, asset: A, pos, rot, scale: 1, model: modelMat(pos, rot, 1), cos: Math.cos(rot), sin: Math.sin(rot), draws: [], drawStart: 0, fallback: 0, visible: false, g: new Float32Array(A.n), gf: new Int32Array(A.n).fill(-9) });
}
// check the model matrix convention against the original instances
{ const o = scene.instances[0]; const mine = modelMat(o.pos, o.rot, o.scale); let e = 0; for (let i = 0; i < 16; i++) e = Math.max(e, Math.abs(mine[i] - o.model[i])); if (e > 1e-5) { console.log('model matrix differs', e); process.exit(1); } }
scene.instances = insts;
let fullTris = 0; for (const it of insts) fullTris += it.asset.tris; scene.fullTris = fullTris;
// ---- GPU side
const decode = async (bytes) => { const r = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.length), w: r.info.width, h: r.info.height }; };
const copy = (img, sx, sy, dst, dx, dy, w, h, dz) => {
  if (dst.format === 'r8unorm') { const r = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r[y * w + x] = img.data[((sy + y) * img.w + sx + x) * 4]; device.queue.writeTexture({ texture: dst, origin: [dx, dy, dz || 0] }, r, { bytesPerRow: w }, [w, h]); return; }
  device.queue.writeTexture({ texture: dst, origin: [dx, dy, dz || 0] }, img.data, { offset: (sy * img.w + sx) * 4, bytesPerRow: img.w * 4 }, [w, h]); };
const tex = new Textures({ device, scene, store, slots: +(process.env.SLOTS || 14), mode: process.env.MODE || 'raw', decode, copy });
const world = new World({ scene, store, device, tex });
const SPL = { begin: 0, request: 0, pump: 0 }; const spikes = [];
if (process.env.SPLIT) for (const [o, k] of [[tex, 'begin'], [tex, 'request'], [store, 'pump']]) { const f = o[k].bind(o); o[k] = (...a) => { const t = performance.now(); const r = f(...a); SPL[k] = performance.now() - t; return r; }; }
const renderer = new Renderer({ device, format: 'rgba8unorm', scene, tex }); await renderer.init();
const W = +(process.env.W || 780), H = +(process.env.H || 1688), TAU = +(process.env.TAU || 2);
const target = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
const G = scene.ground, fov = 50 * Math.PI / 180;
const poses = [];
for (let x = -5; x <= 200; x += 5) {
  poses.push({ name: 'walk ' + x, cam: { target: [x + 4 * Math.cos(0.17), G + 1.7 - 4 * Math.sin(0.17), 0], yaw: -Math.PI / 2, pitch: 0.17, dist: 4 } });
  if (x % 40 === 10) {   // close look at the nearest rock on the right-hand row
    let best = null; for (const it of insts) if (Math.abs(it.pos[2] - 4) < 1.2 && (!best || Math.abs(it.pos[0] - x) < Math.abs(best.pos[0] - x))) best = it;
    poses.push({ name: 'close ' + x + ' (' + best.asset.name + ')', close: true, cam: { target: [best.pos[0], G + 0.35, best.pos[2] - 0.6], yaw: Math.PI, pitch: 0.35, dist: 1.0 } });
  }
}
const heldBytes = () => { let s = 0; for (const b of store.blocks.values()) s += b.length; return s; };
const PL = +(process.env.POSES || 0); if (PL) poses.length = PL;
const SHOT = process.env.SHOT; let shotN = 0;
async function shot(name) {   // W*4 must be a multiple of 256
  const buf = device.createBuffer({ size: W * 4 * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture: target }, { buffer: buf, bytesPerRow: W * 4 }, [W, H]); device.queue.submit([e.finish()]);
  await buf.mapAsync(GPUMapMode.READ); const px = new Uint8Array(buf.getMappedRange().slice(0)); buf.unmap();
  await sharp(Buffer.from(px), { raw: { width: W, height: H, channels: 4 } }).png().toFile(SHOT + '-' + (shotN++) + '.png');
}
const rows = []; const t00 = performance.now();
for (const p of poses) {
  const cam = cameraMatrices(Object.assign({ fovy: fov }, p.cam), W, H);
  const b0 = store.stats.bytes, r0 = store.stats.requests, f0 = fetches, ev0 = tex.stats.evictions, up0 = tex.stats.uploads, pl0 = tex.stats.pagesLoaded, tl0 = world.stats.tilesLoaded;
  const t0 = performance.now(); let st, frames = 0, upd = [], peakNeeded = 0, quietFrames = 0;
  for (; frames < 400; frames++) {
    SPL.begin = SPL.request = SPL.pump = 0; const u0 = performance.now(); st = world.update(cam, TAU, 16); const du = performance.now() - u0; upd.push(du); if (process.env.SPLIT && du > 15) spikes.push({ pose: p.name, frame: frames, ms: +du.toFixed(1), begin: +SPL.begin.toFixed(1), request: +SPL.request.toFixed(1), pump: +SPL.pump.toFixed(1), wanted: st.wanted });
    world.upload(20); renderer.render(target.createView(), cam, world, { texMode: 2 }); await device.queue.onSubmittedWorkDone();
    if (tex.stats.needed > peakNeeded) peakNeeded = tex.stats.needed;
    const settled = !world.busy && st.wanted === 0 && st.morphing === 0 && !tex.learning && (st.texMissing === 0 || tex.stats.full);
    if (settled) { if (++quietFrames > 2) break; } else quietFrames = 0;
    await new Promise((r) => setTimeout(r, 1));
  }
  upd.sort((a, b) => a - b);
  const row = { pose: p.name, frames, settleS: +((performance.now() - t0) / 1000).toFixed(1),
    visibleInst: st.visibleInstances, drawCalls: st.draws + 2, tris: st.trisDrawn, fallback: st.fallback,
    dBytesMB: +((store.stats.bytes - b0) / 1e6).toFixed(2), dRequests: store.stats.requests - r0, dTiles: world.stats.tilesLoaded - tl0, dPagesFirst: tex.stats.pagesLoaded - pl0, dUploads: tex.stats.uploads - up0,
    pagesWanted: peakNeeded, ...(() => { const g = tex.fbGen; let seen = 0, smp = 0, tiny = 0; const cs = []; for (const A of scene.assets) for (let o = 0; o < A.np; o++) if (A.pseen[o] === g) { seen++; smp += A.pcount[o]; cs.push(A.pcount[o]); if (A.pcount[o] < 16) tiny++; } cs.sort((a, b) => a - b); const pm = {}; for (const A of scene.assets) for (let o = 0; o < A.np; o++) if (A.pseen[o] === g) { const k = A.name ? A.name.slice(0, 5) + A.pmip[o] : A.index + ':' + A.pmip[o]; pm[k] = pm[k] || [0, 0]; pm[k][0]++; pm[k][1] += A.pcount[o]; } return { perMip: pm, fbPages: seen, fbSamples: smp, fbTiny: tiny, fbMedSamples: cs.length ? cs[cs.length >> 1] : 0, fbScreenSamples: tex.stats.samples }; })(), slots: tex.nslots, atlasFull: tex.stats.full, sharp: +(tex.stats.sharpShare * 100).toFixed(1), mag: +(tex.stats.magShare * 100).toFixed(1), evictions: tex.stats.evictions - ev0,
    geomGpuMB: +(world.stats.gpuBytes / 1e6).toFixed(1), blocksHeldMB: +(heldBytes() / 1e6).toFixed(1), totalMB: +(store.stats.bytes / 1e6).toFixed(1), totalReq: store.stats.requests,
    updateMsMedian: +upd[upd.length >> 1].toFixed(2), updateMsMax: +upd[upd.length - 1].toFixed(2) };
  rows.push(row); console.log(JSON.stringify(row));
  if (SHOT && p.close) await shot(p.name);
}
if (process.env.SPLIT) { console.log('SPIKES', spikes.length); for (const x of spikes) console.log('SPIKE', JSON.stringify(x)); }
const extra = { texGpuMB: +(tex.gpuBytes / 1e6).toFixed(1), unusedMB: +((store.unusedBytes || 0) / 1e6).toFixed(2), fetchedMB: +(store.stats.bytes / 1e6).toFixed(2), cancelled: store.stats.cancelled, refetched: store.stats.refetched, peakActive: store.stats.peakActive }; console.log('EXTRA', JSON.stringify(extra));
const out = { extra, D, distinctAssets: assets.length, instances: insts.length, fullTris, W, H, TAU, wallS: +((performance.now() - t00) / 1000).toFixed(0), gpuErrors: gpuErr, rows };
fs.writeFileSync(process.env.OUT || '/tmp/t5.json', JSON.stringify(out, null, 1));
console.log('DONE', JSON.stringify({ D, distinct: assets.length, instances: insts.length, fullTris, wallS: out.wallS, gpuErr }));
process.exit(0);
