// Browser part: WebGPU setup, camera input, frame loop, readout. Uses the globals from core.js (inlined above it).
const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('en-US');
const fmtBytes = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
const fmtMs = (ms) => ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms';
const fmtTris = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
const showError = window.__showError;
const setMsg = (t) => { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; };

const DATA_BIN = /*__BIN__*/false;
const PAGE_LISTS = /*__LISTS__*/'';   // every tile's texture-page list (deflated, base64), set by the build
const MEASURE = /[?&]measure(=|&|$)/.test(location.search);   // set by the build for a host that serves binary files (64 KiB block files, no Range)
const canvas = $('view');
const app = { tau: 1, lodColor: false, mipColor: false, texMode: 2, morph: true, grain: true, latency: 0, dragPans: false, dirty: true, lost: false };
window.__app = app;
// far enough to see the whole rock shelf, also on a tall phone screen
function allDist() { const a = (canvas.clientWidth || 16) / (canvas.clientHeight || 9); return Math.min(60, 15 * Math.max(1, 1.25 / a)); }
const cam = { target: [0, 0.3, 0.6], yaw: 0.6, pitch: 0.45, dist: allDist(), fovy: 50 * Math.PI / 180 };
app.cam = cam;
let tween = null, camPrev = null;
function flyTo(v) {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dy = v.yaw - cam.yaw; dy = ((dy + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  tween = { t0: performance.now(), ms: reduce ? 1 : 900, from: { target: cam.target.slice(), yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }, to: { target: v.target, yaw: cam.yaw + dy, pitch: v.pitch, dist: v.dist } };
  app.dirty = true;
}
function stepTween(now) {
  if (!tween) return;
  let k = Math.min(1, (now - tween.t0) / tween.ms); const e = k * k * (3 - 2 * k), a = tween.from, b = tween.to;
  for (let i = 0; i < 3; i++) cam.target[i] = a.target[i] + (b.target[i] - a.target[i]) * e;
  cam.yaw = a.yaw + (b.yaw - a.yaw) * e; cam.pitch = a.pitch + (b.pitch - a.pitch) * e;
  cam.dist = Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * e);
  if (k >= 1) tween = null; app.dirty = true;
}
function clampCam() {
  cam.pitch = Math.max(0.04, Math.min(1.5, cam.pitch)); cam.dist = Math.max(0.35, Math.min(170, cam.dist));
  cam.target[0] = Math.max(-80, Math.min(80, cam.target[0])); cam.target[2] = Math.max(-80, Math.min(80, cam.target[2])); cam.target[1] = Math.max(-0.25, Math.min(6, cam.target[1]));
}
function rotate(dx, dy) { cam.yaw -= dx * 0.006; cam.pitch += dy * 0.006; tween = null; clampCam(); app.dirty = true; }
function pan(dx, dy) {
  const wpp = 2 * cam.dist * Math.tan(cam.fovy / 2) / Math.max(1, canvas.clientHeight);
  const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw), fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
  const fy = wpp / Math.max(Math.sin(cam.pitch), 0.35);
  cam.target[0] += -dx * wpp * rx + dy * fy * fx; cam.target[2] += -dx * wpp * rz + dy * fy * fz;
  tween = null; clampCam(); app.dirty = true;
}
function zoom(f) { cam.dist *= f; tween = null; clampCam(); app.dirty = true; }

// ---- pointer input (mouse, touch and pen through Pointer Events)
const ptrs = new Map(); let pinch = null, lastTap = 0, lastTapXY = [0, 0], moved = 0;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey }); moved = 0; pinch = null; e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
  if (ptrs.size === 1) {
    const panMode = p.button === 2 || p.button === 1 || p.shift || app.dragPans;
    if (panMode) pan(dx, dy); else rotate(dx, dy);
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (pinch) { if (d > 1 && pinch.d > 1) zoom(pinch.d / d); pan(mx - pinch.mx, my - pinch.my); }
    pinch = { d, mx, my };
  }
  e.preventDefault();
});
function pointerEnd(e) {
  const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId); pinch = null;
  if (e.type === 'pointerup' && moved < 8 && ptrs.size === 0) {
    const now = performance.now();
    if (now - lastTap < 350 && Math.hypot(e.clientX - lastTapXY[0], e.clientY - lastTapXY[1]) < 30) { focusAt(e.clientX, e.clientY); lastTap = 0; }
    else { lastTap = now; lastTapXY = [e.clientX, e.clientY]; }
  }
}
canvas.addEventListener('pointerup', pointerEnd); canvas.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { zoom(Math.exp((e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey ? 0.01 : 0.0015))); e.preventDefault(); }, { passive: false });
const keys = new Set();
window.addEventListener('keydown', (e) => { if (e.target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)) return; keys.add(e.key.toLowerCase()); app.dirty = true; });
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
function stepKeys(dt) {
  if (!keys.size) return;
  const s = dt * 0.6; let dx = 0, dy = 0;
  if (keys.has('a') || keys.has('arrowleft')) dx += s; if (keys.has('d') || keys.has('arrowright')) dx -= s;
  if (keys.has('w') || keys.has('arrowup')) dy += s; if (keys.has('s') || keys.has('arrowdown')) dy -= s;
  if (dx || dy) pan(dx, dy);
  if (keys.has('q') || keys.has('-')) zoom(1 + dt * 0.0015); if (keys.has('e') || keys.has('=') || keys.has('+')) zoom(1 - dt * 0.0015);
}
// Double tap or double click: orbit around what is under the pointer (tile-box accuracy).
function focusAt(cx, cy) {
  if (!app.world || !app.lastCam) return;
  const r = canvas.getBoundingClientRect(), c = app.lastCam;
  const nx = ((cx - r.left) / r.width) * 2 - 1, ny = 1 - ((cy - r.top) / r.height) * 2;
  let d = [c.fwd[0] + nx * c.tanX * c.right[0] + ny * c.tanY * c.up[0], c.fwd[1] + nx * c.tanX * c.right[1] + ny * c.tanY * c.up[1], c.fwd[2] + nx * c.tanX * c.right[2] + ny * c.tanY * c.up[2]];
  const l = Math.hypot(d[0], d[1], d[2]); d = [d[0] / l, d[1] / l, d[2] / l];
  let hit = app.world.pick(c.eye, d);
  if (!hit && d[1] < -1e-3) { const t = (app.scene.ground - c.eye[1]) / d[1]; hit = [c.eye[0] + d[0] * t, app.scene.ground, c.eye[2] + d[2] * t]; }
  if (!hit) return;
  const dist = Math.hypot(hit[0] - c.eye[0], hit[1] - c.eye[1], hit[2] - c.eye[2]);
  flyTo({ target: hit, yaw: cam.yaw, pitch: cam.pitch, dist: Math.max(0.6, dist * 0.45) });
}

// ---- controls (lil-gui style panel)
const VIEWS = {
  all: () => ({ target: [0, 0.3, 0.6], yaw: 0.6, pitch: 0.45, dist: allDist() }),
  shelf: () => ({ target: [2.65, 0.15, 2.38], yaw: 0.9, pitch: 0.4, dist: 1.8 }),     // namaqualand_boulder_05, 1.4 m, 0.25 mm texels
  boulder: () => ({ target: [0, 0.45, 0], yaw: 1.2, pitch: 0.25, dist: 6 }),          // coast_rocks_05, 4 m, 0.72 mm texels
  surface: () => ({ target: [2.65, 0.26, 2.38], yaw: 0.9, pitch: 1.0, dist: 0.5 }),   // top of the small boulder, about where a pixel meets a texel on a phone
};
const onSel = (id, f) => $(id).addEventListener('change', (e) => { f(e.target.value); app.dirty = true; });
onSel('g-view', (v) => { if (VIEWS[v]) flyTo(VIEWS[v]()); $('g-view').value = ''; });
onSel('g-tex', (v) => { app.texMode = +v; if (app.tex) app.tex.quiet = 0; });
onSel('g-dbg', (v) => { app.lodColor = v === 'lod'; app.mipColor = v === 'mip'; legend(); });
onSel('g-tau', (v) => { app.tau = +v; if (app.tex) app.tex.quiet = 0; });
onSel('g-drag', (v) => { app.dragPans = v === 'pan'; });
onSel('g-lat', (v) => { app.latency = +v; });
$('g-morph').addEventListener('change', (e) => { app.morph = e.target.checked; app.dirty = true; });
$('g-grain').addEventListener('change', (e) => { app.grain = e.target.checked; app.dirty = true; });
$('g-again').addEventListener('click', () => restart(null));
$('stats').addEventListener('click', () => { $('stats').classList.toggle('open'); lastHud = 0; app.hudDirty = true; });
function legend() {
  const on = app.lodColor || app.mipColor; $('legend').hidden = !on;
  $('legend').innerHTML = (app.lodColor ? 'LOD ' : 'mip ') + LOD_COLORS_CSS.map((c, i) => '<span><i style="background:' + c + '"></i>' + i + '</span>').join('');
}

// ---- start
const first = { done: false, ms: 0, bytes: 0, requests: 0 };
const sharp = { since: performance.now(), settled: false, last: null };
let camKey = '';
let ctx = null, device = null, format = null, lastHud = 0, lastT = 0, cpuMs = 0, rafMs = 0, errCount = 0;
function restart(mode) {
  if (!app.world) return;
  app.world.reset(); app.store.reset(mode || app.store.mode, 'reload');
  wireMark = performance.now(); first.done = false; first.t0 = performance.now(); sharp.settled = false; sharp.since = performance.now(); sharp.last = null; app.dirty = true;
}
const MAX_PIXELS = 2.4e6;
function resize() {
  // at most 2x, and at most about 2.4 million pixels: triangles, texture pages and memory all grow with the pixel count
  const cw = Math.max(1, canvas.clientWidth), ch = Math.max(1, canvas.clientHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (cw * ch))), w = Math.max(1, Math.round(cw * dpr)), h = Math.max(1, Math.round(ch * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h; app.dirty = true;
    if (ctx && device) ctx.configure({ device, format, alphaMode: 'opaque' });
  }
}
// What actually crossed the network for the data files, when the browser reports it (after any compression by the host).
let wireMark = 0;
function wireBytes() {
  try {
    let sum = 0;
    for (const e of performance.getEntriesByType('resource')) if (e.startTime >= wireMark && /(s\d+|b\/\d+)\.txt(\?|$)|b\/\d+\.bin(\?|$)/.test(e.name)) sum += e.encodedBodySize || 0;
    return sum;
  } catch (e) { return 0; }
}
try { performance.setResourceTimingBufferSize(4000); } catch (e) { /* not available */ }
// stats.js-style graphs: frame ms in the box, requests in flight (and cap) in the open panel
const gFrame = new Float32Array(88), gNet = new Float32Array(220); let gPos = 0, nPos = 0, fpsN = 0, fpsT = 0, fps = 0;
function spark(cv, data, pos, max, color, cap) {
  const g = cv.getContext && cv.getContext('2d'); if (!g) return; const W = cv.width, H = cv.height, n = data.length, sx = W / n;
  g.fillStyle = '#002'; g.fillRect(0, 0, W, H); g.fillStyle = color;
  for (let i = 0; i < n; i++) { const v = data[(pos + i) % n], h = Math.min(H, v / max * H); g.fillRect(i * sx, H - h, Math.ceil(sx), h); }
  if (cap) { g.fillStyle = '#f80'; g.fillRect(0, H - Math.min(H, cap / max * H), W, 1); }
}
function row(k, v, h) { return '<tr' + (h ? ' class="h"' : '') + '><td>' + k + '</td><td>' + v + '</td></tr>'; }
function hud(now, st) {
  if (now - lastHud < 250) return; lastHud = now;
  $('s-fps').textContent = fps ? fps.toFixed(0) : '-'; $('s-ms').textContent = rafMs ? rafMs.toFixed(1) : '-';
  spark($('graph'), gFrame, gPos, 50, '#0ff');
  if (!$('stats').classList.contains('open')) return;
  const S = app.store, W = app.world, sc = app.scene, T = app.tex && !app.tex.disabled ? app.tex : null, R = app.renderer;
  spark($('net'), gNet, nPos, Math.max(S.maxInFlight, 4), '#0f0', S.maxInFlight);
  const mm = (v) => v >= 1 ? v.toFixed(2) + ' m' : v >= 0.01 ? (v * 100).toFixed(1) + ' cm' : (v * 1000).toFixed(2) + ' mm';
  const c = app.lastCam ? W.centre(app.lastCam) : null, g = R.gpuMs, wire = wireBytes(), u = S.unusedBytes;
  let h = row('frame', 'cpu ' + cpuMs.toFixed(1) + ' / gpu ' + (g != null ? g.toFixed(2) : 'n/a') + ' ms') + row('res', canvas.width + 'x' + canvas.height + ' @' + (window.devicePixelRatio || 1).toFixed(2)) +
    row('draw calls', nf.format(st.cutTiles + 1)) + row('tris', fmtTris(st.trisDrawn) + ' / ' + fmtTris(sc.fullTris)) +
    row('tiles', 'cut ' + st.cutTiles + ' · res ' + W.stats.tilesLoaded + '/' + sc.tiles + ' · Lmax ' + st.maxLevelDrawn) +
    row('LOD', 'err ' + app.tau + ' px · morphing ' + st.morphing + ' · fallback ' + st.fallback);
  if (c) h += row('center', 'L' + c.level + '/' + c.maxLevel + (c.leaf ? ' leaf' : '') + ' · px ' + mm(c.pixel) + ' · edge ' + mm(c.edge)) +
    (T && app.texMode > 0 && c.fb ? row('mip', 'want ' + c.needMip + ' / sampled ' + (c.haveMip < 0 ? '-' : c.haveMip) + (c.mag ? ' · texel ' + mm(c.texel) + ' > px' : '')) : '');
  if (T) h += row('VT pages', 'res ' + T.stats.resident + '/' + T.nslots + ' · want ' + T.stats.needed + (T.stats.full ? ' FULL' : '')) +
    row('VT sharp', (T.stats.sharpShare * 100).toFixed(1) + '% · mag ' + (T.stats.magShare * 100).toFixed(1) + '% · evict ' + T.stats.evictions);
  h += row('net', '', true) +
    row('in flight', S.active + ' / ' + S.maxInFlight + ' (peak ' + (S.stats.peakActive || 0) + ')' + (app.proto ? ' · ' + app.proto : '')) +
    row('requests', nf.format(S.stats.requests) + (S.stats.requests ? ' · avg ' + (S.stats.sumMs / S.stats.requests).toFixed(0) + ' ms' : '') + ' · queued ' + S.queue.filter((b) => !S.blocks.has(b) && !S.inflight.has(b)).length) +
    row('cancelled', (S.stats.cancelled || 0) + ' · refetched ' + (S.stats.refetched || 0)) +
    row('fetched', fmtBytes(S.stats.bytes) + ' / ' + fmtBytes(sc.fileSize) + (u !== undefined ? ' · unused ' + fmtBytes(u) : '')) +
    row('split', 'geo ' + fmtBytes(W.stats.payloadBytes) + ' · tex ' + (T ? fmtBytes(T.stats.bytes) + ' (' + T.stats.pagesLoaded + ' pg)' : '-') + ' · hdr ' + fmtBytes(sc.headerBytes || 0)) +
    row('wire', wire ? fmtBytes(wire) : 'n/a') + row('files', S.mode === 'range' ? 'range' : S.mode === 'blocks' ? (64 * S.fileBlocks) + ' KB' + (S.bin ? ' bin' : ' b64') : '-') +
    row('first frame', first.done ? fmtMs(first.ms) + ' · ' + fmtBytes(first.bytes) + ' · ' + first.requests + ' req' : '-') +
    row('settled', sharp.settled ? (sharp.last == null ? 'yes' : fmtMs(sharp.last)) : 'no · tex missing ' + (T ? T.stats.missing : 0));
  const dc = Math.max(1, W.stats.decodeCount);
  h += row('decode', 'tile ' + (W.stats.decodeMs / dc).toFixed(2) + ' ms' + (T && T.stats.uploads ? ' · page ' + (T.stats.decodeMs / T.stats.uploads).toFixed(1) + ' + ' + (T.stats.uploadMs / T.stats.uploads).toFixed(2) + ' ms' : '')) +
    row('VRAM', 'geo ' + fmtBytes(W.stats.gpuBytes) + (T ? ' · tex ' + fmtBytes(T.gpuBytes) + ' ' + T.mode : '') + ' · fb ' + fmtBytes(R.fbBytes || 0)) +
    row('gpu', app.device || 'n/a');
  $('s-rows').innerHTML = h;
}
function frame(now) {
  requestAnimationFrame(frame);
  if (app.lost || !app.world || app.measuring) return;
  try {
    const dt = Math.min(100, now - lastT); lastT = now;
    resize(); stepTween(now); stepKeys(dt);
    if (app.store) { gNet[nPos] = app.store.active; nPos = (nPos + 1) % gNet.length; }
    fpsN++; if (now - fpsT >= 500) { fps = fpsN * 1000 / (now - fpsT); fpsN = 0; fpsT = now; }
    if (dt > 0) { gFrame[gPos] = dt; gPos = (gPos + 1) % gFrame.length; }
    if (!app.dirty && !app.world.busy) { if (app.hudDirty && app.lastStats) { app.hudDirty = false; lastHud = 0; hud(now, app.lastStats); } return; }
    if (canvas.width < 2 || canvas.height < 2) return;
    app.dirty = false;
    const t0 = performance.now();
    const c = cameraMatrices(cam, canvas.width, canvas.height); app.lastCam = c;
    const T = app.tex && !app.tex.disabled ? app.tex : null;
    const key = cam.target[0] + ',' + cam.target[1] + ',' + cam.target[2] + ',' + cam.yaw + ',' + cam.pitch + ',' + cam.dist + ',' + canvas.width + ',' + canvas.height;
    if (key !== camKey) { camKey = key; if (T) T.quiet = 0; }   // the view changed: ask the screen again which texture pages it uses
    // the camera a moment from now: a fly-to's end, or the current drag or key motion carried on for about two round trips
    let ahead = null;
    if (tween) ahead = cameraMatrices(Object.assign({}, cam, tween.to), canvas.width, canvas.height);
    else if (camPrev && dt > 0 && now - camPrev.t < 100) {
      const k = Math.min(400, 2 * (app.store && app.store.typicalMs() < 1e8 ? app.store.typicalMs() : 150)) / (now - camPrev.t);
      const f = { fovy: cam.fovy, yaw: cam.yaw + (cam.yaw - camPrev.yaw) * k, pitch: Math.max(0.04, Math.min(1.5, cam.pitch + (cam.pitch - camPrev.pitch) * k)), dist: Math.max(0.35, cam.dist * Math.pow(cam.dist / camPrev.dist, k)),
        target: cam.target.map((v, i) => v + (v - camPrev.target[i]) * k) };
      if (f.yaw !== cam.yaw || f.pitch !== cam.pitch || f.dist !== cam.dist || f.target.some((v, i) => v !== cam.target[i])) ahead = cameraMatrices(f, canvas.width, canvas.height);
    }
    camPrev = { t: now, yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, target: cam.target.slice() };
    const st = app.world.update(c, app.tau, dt, { morph: app.morph, ahead });
    const up = app.world.upload(5);
    app.renderer.render(ctx.getCurrentTexture().createView(), c, app.world, { lodColor: app.lodColor, texMode: app.texMode, mipColor: app.mipColor, grain: app.grain });
    cpuMs += (performance.now() - t0 - cpuMs) * 0.15; if (dt < 100 && dt > 0) rafMs += (dt - rafMs) * 0.1;
    const texWait = !!T && app.texMode > 0 && (T.stats.missing > 0 || T.learning);
    const settled = st.wanted === 0 && st.fallback === 0 && st.morphing === 0 && !app.world.busy && !texWait;
    if (!first.done && st.visibleInstances > 0 && app.scene.instances.every((i) => !i.visible || i.draws.length > 0)) {
      first.done = true; first.ms = performance.now() - (first.t0 || 0); first.bytes = app.store.stats.bytes; first.requests = app.store.stats.requests;
    }
    if (settled && !sharp.settled) { sharp.settled = true; sharp.last = performance.now() - sharp.since; }
    else if (!settled && sharp.settled) { sharp.settled = false; sharp.since = performance.now(); }
    if (up > 0 || st.wanted > 0 || st.fallback > 0 || st.morphing > 0 || texWait) app.dirty = true;
    if (!app.dirty && !tween && !keys.size && ptrs.size === 0) lastHud = 0;   // last frame before going idle: show final numbers
    hud(now, st); app.lastStats = st;
  } catch (e) {
    if (errCount++ < 5) showError('그리는 중 오류: ' + (e && e.message || e));
  }
}
// ---------------------------------------------------------------- measure mode (?measure, or no WebGPU adapter)
// Same traversal and request path, drawing off, along a fixed camera path. Output is plain text in the page.
async function measure(why) {
  const out = document.createElement('pre'); out.id = 'measure';
  out.style.cssText = 'position:fixed;inset:0;margin:0;padding:8px;overflow:auto;background:#000;color:#ddd;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;z-index:99;white-space:pre';
  document.body.appendChild(out); setMsg(''); app.measuring = true;
  const log = (t) => { out.textContent += t + '\n'; };
  try { performance.setResourceTimingBufferSize(100000); } catch (e) { /* not available */ }
  let proto = ''; try { const nav = performance.getEntriesByType('navigation')[0]; proto = nav && nav.nextHopProtocol || ''; } catch (e) { proto = ''; }
  app.proto = proto; app.maxInFlight = proto === 'http/1.1' || proto === 'http/1.0' ? 6 : 16;
  const W0 = 1280, H0 = 720;
  log('measure ' + why + ' · nav ' + (proto || '?') + ' · cap ' + app.maxInFlight + ' · view ' + W0 + 'x' + H0 + ' · ' + navigator.userAgent);
  const T0 = performance.now(), err = (e) => log('error ' + (e && e.message || e));
  const store = new BlockStore({ base: '', dir: /*__DIR__*/'b/', bin: DATA_BIN, noRange: DATA_BIN, fileBlocks: DATA_BIN ? 1 : /*__FB__*/2, maxInFlight: app.maxInFlight, fetchFn: (u, o) => fetch(u, o), latency: () => 0, onChange: () => {}, onError: err });
  app.store = store;
  const scene = await loadScene(store); app.scene = scene;
  try { if (await applyLists(scene, PAGE_LISTS)) scene.listsShipped = true; } catch (e) { err(e); }
  const probe = new PageProbe({ scene, store, slots: 1296 });
  const world = new World({ scene, store, device: null, tex: probe, onError: err });
  app.world = world; app.tex = null;
  log('header ' + fmtMs(performance.now() - T0) + ' · tiles ' + scene.tiles + ' · page lists ' + (scene.listsShipped ? 'in page' : 'in tiles'));
  const phases = [], tick = () => new Promise((r) => setTimeout(r, 16));
  const run = async (name, view) => {
    const p = { name, t0: performance.now() - T0, req0: store.stats.requests };
    if (view) flyTo(view);
    let last = performance.now(), calm = 0;
    for (;;) {
      await tick(); const now = performance.now(), dt = now - last; last = now;
      stepTween(now);
      const c = cameraMatrices(cam, W0, H0), ahead = tween ? cameraMatrices(Object.assign({}, cam, tween.to), W0, H0) : null;
      const st = world.update(c, app.tau, dt, { morph: app.morph, ahead }); world.upload(5);
      const quiet = !tween && st.wanted === 0 && st.fallback === 0 && st.morphing === 0 && !world.busy && probe.stats.missing === 0 && store.active === 0;
      calm = quiet ? calm + dt : 0;
      if (calm >= 300) { p.result = 'settled'; break; }
      if (now - T0 - p.t0 > 20000) { p.result = 'timeout · wanted ' + st.wanted + ' · fallback ' + st.fallback + ' · pages missing ' + probe.stats.missing; break; }
    }
    p.t1 = performance.now() - T0; p.req = store.stats.requests - p.req0; phases.push(p);
  };
  await run('start', null);
  for (const v of ['shelf', 'boulder', 'surface', 'all']) await run(v, VIEWS[v]());
  // resource timing of the data files only
  const rx = /(?:^|\/)((?:[a-z]+\/)?\d+\.(?:bin|txt))(?:\?|$)/;
  const rows = [];
  for (const e of performance.getEntriesByType('resource')) {
    const m = rx.exec(e.name.split('#')[0]); if (!m) continue;
    rows.push({ f: m[1], s: e.startTime - T0, e: (e.responseEnd || e.startTime + e.duration) - T0, p: e.nextHopProtocol || '', b: e.encodedBodySize || 0 });
  }
  rows.sort((a, b) => a.s - b.s);
  const stats = (rs, a, b) => {
    if (!rs.length) return 'req 0';
    const ev = []; for (const r of rs) { ev.push([r.s, 1], [Math.max(r.e, r.s), -1]); }
    ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    let n = 0, max = 0, t = ev[0][0], busy = 0, one = 0, area = 0, gaps = 0, gapMs = 0, gapMax = 0;
    for (const [x, d] of ev) {
      const dt = x - t; if (dt > 0) { if (n > 0) { busy += dt; area += n * dt; if (n === 1) one += dt; } else { gaps++; gapMs += dt; if (dt > gapMax) gapMax = dt; } }
      t = x; n += d; if (n > max) max = n;
    }
    const span = ev[ev.length - 1][0] - ev[0][0];
    return 'req ' + rs.length + ' · span ' + span.toFixed(0) + ' ms · in flight max ' + max + ' mean ' + (busy ? area / busy : 0).toFixed(1) + ' · one in flight ' + (busy ? 100 * one / busy : 0).toFixed(0) + '% · idle gaps ' + gaps + ' total ' + gapMs.toFixed(0) + ' ms max ' + gapMax.toFixed(0) + ' ms';
  };
  log('');
  log('summary total   ' + stats(rows));
  for (const p of phases) log('summary ' + (p.name + '     ').slice(0, 8) + stats(rows.filter((r) => r.s >= p.t0 && r.s < p.t1)) + ' · ' + p.result + ' ' + fmtMs(p.t1 - p.t0));
  log('store requests ' + store.stats.requests + ' · cancelled ' + (store.stats.cancelled || 0) + ' · refetched ' + (store.stats.refetched || 0) + ' · peak ' + (store.stats.peakActive || 0) + ' · bytes ' + fmtBytes(store.stats.bytes) + ' · pages ' + probe.stats.resident + ' (' + fmtBytes(probe.stats.bytes) + ')');
  log('');
  log('phase    t0 ms   t1 ms');
  for (const p of phases) log((p.name + '        ').slice(0, 8) + ' ' + p.t0.toFixed(0).padStart(6) + '  ' + p.t1.toFixed(0).padStart(6));
  log('');
  log('file          start ms   end ms  dur ms  protocol  bytes');
  for (const r of rows) log((r.f + '              ').slice(0, 13) + ' ' + r.s.toFixed(1).padStart(8) + ' ' + r.e.toFixed(1).padStart(8) + ' ' + (r.e - r.s).toFixed(1).padStart(7) + '  ' + (r.p + '        ').slice(0, 8) + '  ' + r.b);
  log('end');
  document.title = 'measure done';
}
async function start() {
  if (MEASURE) return measure('flag');
  if (!navigator.gpu) return measure('no WebGPU');
  setMsg('init');
  const adapter = await navigator.gpu.requestAdapter();
  try { const ai = adapter && (adapter.info || (adapter.requestAdapterInfo && await adapter.requestAdapterInfo())); app.device = ai ? [ai.vendor, ai.architecture, ai.device, ai.description].filter(Boolean).join(' ') : ''; } catch (e) { app.device = ''; }
  if (!adapter) return measure('no WebGPU adapter');
  const feats = ['timestamp-query', 'texture-compression-bc', 'texture-compression-etc2'].filter((f) => adapter.features.has(f));
  device = await adapter.requestDevice({ requiredFeatures: feats });
  device.addEventListener('uncapturederror', (e) => { if (errCount++ < 5) showError('GPU 오류: ' + (e.error && e.error.message || e.error)); });
  device.lost.then((info) => { app.lost = true; showError('GPU 장치를 잃었어요 (' + (info && info.reason || '이유 모름') + '): ' + (info && info.message || '') + ' 페이지를 새로 고쳐 주세요.'); });
  ctx = canvas.getContext('webgpu');
  if (!ctx) { setMsg('no webgpu canvas context'); return; }
  format = navigator.gpu.getPreferredCanvasFormat();
  resize(); ctx.configure({ device, format, alphaMode: 'opaque' });
  setMsg('loading header');
  // plain relative addresses: the page's own files sit next to it, wherever the host puts the page
  // HTTP/1.1 allows 6 connections per host, so more requests only queue; HTTP/2 and /3 carry many on one connection, and with
  // 64 KiB files the limit on requests in flight times the latency was what capped the stream (desktop study: about 60 requests/s).
  let proto = ''; try { const nav = performance.getEntriesByType('navigation')[0]; proto = nav && nav.nextHopProtocol || ''; } catch (e) { proto = ''; }
  app.proto = proto; app.maxInFlight = proto === 'http/1.1' || proto === 'http/1.0' ? 6 : 16;
  const store = new BlockStore({ base: '', dir: /*__DIR__*/'b/', bin: DATA_BIN, noRange: DATA_BIN, fileBlocks: DATA_BIN ? 1 : /*__FB__*/2, maxInFlight: app.maxInFlight, fetchFn: (u, o) => fetch(u, o), latency: () => app.latency, onChange: () => { app.dirty = true; }, onError: showError });
  app.store = store;
  const scene = await loadScene(store); app.scene = scene;
  try { if (await applyLists(scene, PAGE_LISTS)) scene.listsShipped = true; } catch (e) { showError('page lists: ' + (e && e.message || e)); }
  // Texture pages are WebP images: the browser decodes them off the main thread and copies them straight into the atlas.
  let tex = null;
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('createImageBitmap이 없음');
    const plain = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
    const decode = async (bytes) => { const b = new Blob([bytes], { type: 'image/webp' }); try { return await createImageBitmap(b, plain); } catch (e) { return await createImageBitmap(b); } };
    const copy = (img, sx, sy, dst, dx, dy, w, h, dz) => device.queue.copyExternalImageToTexture({ source: img, origin: [sx, sy] }, { texture: dst, origin: [dx, dy, dz || 0] }, [w, h]);
    // pages are block-compressed on the GPU: 12 bits per texel (BC1 + BC5, or ETC2 + EAC RG11), 101 KB a slot;
    // without either feature they stay uncompressed (48 bits, 406 KB a slot) and the atlas stays small
    const want = new URLSearchParams(location.search).get('tex'), auto = pickEncMode(device.features), mode = want === 'raw' || (want && want === auto) ? want : auto, px = canvas.width * canvas.height;
    const k = 256 / scene.tex.page, lim = Math.floor(device.limits.maxTextureDimension2D / (scene.tex.page + 2 * scene.tex.gutter));
    const slots = Math.min(lim, Math.round(k * (mode === 'raw' ? (px <= 1.0e6 ? 12 : 14) : px <= 1.0e6 ? 14 : px <= 2.0e6 ? 18 : 22)));   // 128 px pages compressed: 784, 1296 or 1936 slots, 20, 34 or 51 MB of atlas
    app.encMode = mode;
    tex = new Textures({ device, scene, store, slots, mode, decode, copy, release: (img) => { try { img.close(); } catch (e) { /* already closed */ } }, onError: showError });
  } catch (e) { tex = null; showError('텍스처를 준비하지 못해서 텍스처 없이 그립니다: ' + (e && e.message || e)); }
  app.tex = tex;
  const world = new World({ scene, store, device, tex, onError: showError });
  const renderer = new Renderer({ device, format, scene, tex, onError: showError });
  // first round of requests now: the tiles and pages this view needs are known from the index, so they need not wait for the shaders
  try { resize(); if (canvas.width > 1 && canvas.height > 1) world.update(cameraMatrices(cam, canvas.width, canvas.height), app.tau, 0, { morph: app.morph }); } catch (e) { /* the first frame asks again */ }
  await renderer.init();
  renderer.onGpuMs = () => { app.hudDirty = true; };
  app.renderer = renderer; app.world = world;
    setMsg(''); document.body.classList.add('ready'); app.dirty = true;
}
first.t0 = 0;
requestAnimationFrame(frame);
start().catch((e) => { setMsg(''); showError('시작하지 못했어요: ' + (e && e.message || e)); });
