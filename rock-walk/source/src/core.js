// Rock tile streaming core: block store (HTTP Range with block-file fallback), scene header,
// tile decode, LOD selection with geomorph, a virtual texture (page table + atlas) and a small WebGPU renderer.
// Runs in a browser and in Node (tests).
import { MeshoptDecoder } from './meshopt_decoder_reference.js';
import { PageEncoder, ENC_FORMATS } from './enc.js';

export const BLOCK = 65536, PART_BLOCKS = 256, PROBE_BLOCKS = 3, VSTRIDE = 16, MORPH_MS = 160;
export const PREFETCH = 0.4, HEADER_GUESS = 2 * 65536;
export const CANCEL_MS = 120, AHEAD_MAX = 512;   // a request nobody has listed for this long is cancelled (time, not frames: frame rates differ 10x between devices); most tiles asked for ahead of their parents per frame   // children are fetched once a tile's screen error passes this share of the limit
const NONE = 0, INFLATING = 1, INFLATED = 2, READY = 3, FAILED = 4;
export const STATE = { NONE, INFLATING, INFLATED, READY, FAILED };

// ---------------------------------------------------------------- math (column-major 4x4)
export function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
// Reversed-Z, infinite far plane: depth is 1 at the near plane and falls to 0 far away.
export function perspectiveRevZ(fovy, aspect, near) {
  const f = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[11] = -1; o[14] = near;
  return o;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function lookAt(eye, target) {
  const f = norm(sub(target, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const o = new Float32Array(16);
  o[0] = r[0]; o[4] = r[1]; o[8] = r[2]; o[12] = -dot(r, eye);
  o[1] = u[0]; o[5] = u[1]; o[9] = u[2]; o[13] = -dot(u, eye);
  o[2] = -f[0]; o[6] = -f[1]; o[10] = -f[2]; o[14] = dot(f, eye);
  o[15] = 1;
  return { view: o, right: r, up: u, fwd: f };
}
export function modelMat(pos, rot, s) {
  const c = Math.cos(rot), n = Math.sin(rot), o = new Float32Array(16);
  o[0] = c * s; o[2] = -n * s; o[5] = s; o[8] = n * s; o[10] = c * s;
  o[12] = pos[0]; o[13] = pos[1]; o[14] = pos[2]; o[15] = 1;
  return o;
}
// Orbit camera state -> matrices. cam = {target:[x,y,z], yaw, pitch, dist, fovy}
export function cameraMatrices(cam, width, height) {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const eye = [cam.target[0] + cam.dist * cp * Math.sin(cam.yaw), cam.target[1] + cam.dist * sp, cam.target[2] + cam.dist * cp * Math.cos(cam.yaw)];
  const la = lookAt(eye, cam.target), near = Math.max(0.02, Math.min(0.5, cam.dist * 0.02));
  const proj = perspectiveRevZ(cam.fovy, width / height, near);
  const tanY = Math.tan(cam.fovy / 2);
  return { eye, view: la.view, proj, viewProj: mul4(proj, la.view), right: la.right, up: la.up, fwd: la.fwd, tanY, tanX: tanY * width / height,
    K: height / (2 * tanY), width, height };
}

// ---------------------------------------------------------------- base64 (the host serves text, not binary files)
const B64 = new Uint8Array(256);
for (let i = 0; i < 64; i++) B64['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.charCodeAt(i)] = i;
// a: ASCII codes of base64 text whose length is a multiple of 4 (padding only at the very end)
export function b64decode(a) {
  let n = a.length; while (n > 0 && (a[n - 1] === 61 || a[n - 1] === 10 || a[n - 1] === 13)) n--;
  const out = new Uint8Array(Math.floor(n * 3 / 4)); let o = 0, i = 0;
  for (; i + 4 <= n; i += 4) {
    const v = (B64[a[i]] << 18) | (B64[a[i + 1]] << 12) | (B64[a[i + 2]] << 6) | B64[a[i + 3]];
    out[o++] = v >> 16; out[o++] = (v >> 8) & 255; out[o++] = v & 255;
  }
  if (n - i === 3) { const v = (B64[a[i]] << 18) | (B64[a[i + 1]] << 12) | (B64[a[i + 2]] << 6); out[o++] = v >> 16; out[o++] = (v >> 8) & 255; }
  else if (n - i === 2) { const v = (B64[a[i]] << 18) | (B64[a[i + 1]] << 12); out[o++] = v >> 16; }
  return out;
}
// characters [cs, ce) of the base64 text hold bytes [s, e) (plus up to two spare bytes on each side)
export function b64span(s, e, fileSize) {
  const cs = Math.floor(s / 3) * 4; let ce = Math.ceil(e / 3) * 4;
  if (fileSize !== Infinity) ce = Math.min(ce, Math.ceil(fileSize / 3) * 4);
  return { cs, ce, skip: s - Math.floor(s / 3) * 3 };
}


// ---------------------------------------------------------------- block store
// The scene is one static file read in fixed 64 KiB blocks, the way GDAL reads a cloud-optimized GeoTIFF.
// 'range' : HTTP Range, neighbouring blocks merged into one request. The file is stored in parts of 16 MiB (s0.txt, s1.txt, ...).
// 'blocks': the same bytes pre-split into one file per block, for hosts that ignore Range.
// Both are stored as base64 text: 4 characters carry 3 bytes, so a byte range maps to a character range.
export class BlockStore {
  // bin: the host serves binary files, so parts (s0.bin, ...) and blocks (b/000.bin, ...) are plain bytes; without it, base64 text.
  // noRange: the host is known to answer Range with the whole file (Cloudflare Workers static assets do), so go straight to block files.
  constructor({ base, dir = 'b/', bin, noRange, fileBlocks, fetchFn, latency, maxInFlight = 6, maxMerge = 4, onChange, onError, now }) {
    this.base = base; this.dir = dir; this.bin = !!bin; this.noRange = !!noRange; this.fileBlocks = fileBlocks || 1; /* blocks held by one fallback file */ this.fetchFn = fetchFn; this.latency = latency || (() => 0);
    this.maxInFlight = maxInFlight; this.maxMerge = maxMerge; this.onChange = onChange || (() => {}); this.onError = onError || (() => {});
    this.now = now || (() => performance.now());
    this.mode = 'probe'; this.rangeOk = null; this.probeNote = ''; this.rangeFails = 0;
    this.blocks = new Map(); this.inflight = new Set(); this.active = 0; this.failed = new Map();
    this.reqs = new Set(); this.queue = []; this.queueSet = new Set(); this.pumpN = 0; this.used = new Set(); this.cancelledBlocks = new Set();
    this.fileSize = Infinity; this.nblocks = Infinity; this.cacheMode = undefined;
    this.stats = { requests: 0, bytes: 0, chars: 0, rangeRequests: 0, blockRequests: 0, mergedBlocks: 0, lastMs: 0, sumMs: 0, cancelled: 0, refetched: 0, peakActive: 0 };
    this.gen = 0;
  }
  setFileSize(n) { this.fileSize = n; this.nblocks = Math.ceil(n / BLOCK); }
  has(b) { return this.blocks.has(b); }
  hasRange(off, len) { for (let b = Math.floor(off / BLOCK), e = Math.floor((off + len - 1) / BLOCK); b <= e; b++) if (!this.blocks.has(b)) return false; return true; }
  slice(off, len) {
    for (let b = Math.floor(off / BLOCK), e = Math.floor((off + len - 1) / BLOCK); b <= e; b++) this.used.add(b);
    const out = new Uint8Array(len); let p = 0;
    while (p < len) {
      const b = Math.floor((off + p) / BLOCK), o = (off + p) % BLOCK, blk = this.blocks.get(b);
      const n = Math.min(len - p, blk.length - o);
      if (n <= 0) throw new Error('블록 ' + b + '이 짧습니다');
      out.set(blk.subarray(o, o + n), p); p += n;
    }
    return out;
  }
  async _delay() { const ms = this.latency(); if (ms > 0) await new Promise((r) => setTimeout(r, ms)); }
  _opts(extra, signal) { const o = Object.assign({}, extra); if (this.cacheMode) o.cache = this.cacheMode; if (signal) o.signal = signal; return o; }
  // First read: ask for the first blocks with Range. 206 with the right length means Range works here.
  async probe() {
    if (this.noRange) { this.mode = 'blocks'; this.rangeOk = false; this.probeNote = '이 호스트는 Range에 파일 전체로 답함'; return; }
    const want = PROBE_BLOCKS * BLOCK, t0 = this.now(), gen = this.gen;
    this.active++; for (let i = 0; i < PROBE_BLOCKS; i++) this.inflight.add(i);
    try {
      await this._delay();
      const sp = this.bin ? { ce: want } : b64span(0, want, Infinity);
      const res = await this.fetchFn(this.base + (this.bin ? 's0.bin' : 's0.txt'), this._opts({ headers: { Range: 'bytes=0-' + (sp.ce - 1) } }));
      if (res.status === 206) {
        const txt = new Uint8Array(await res.arrayBuffer());
        if (gen !== this.gen) return;
        this.stats.requests++; this.stats.rangeRequests++; if (!this.bin) this.stats.chars += txt.length;
        if (txt.length === sp.ce) {
          const buf = this.bin ? txt : b64decode(txt).subarray(0, want); this.stats.bytes += buf.length;
          for (let i = 0; i < PROBE_BLOCKS; i++) this.blocks.set(i, buf.subarray(i * BLOCK, (i + 1) * BLOCK)); this.stats.mergedBlocks += PROBE_BLOCKS;
          this.mode = 'range'; this.rangeOk = true; this.probeNote = '206';
        } else { this.mode = 'blocks'; this.rangeOk = false; this.probeNote = '206인데 길이가 ' + txt.length; }
      } else {
        // 200 means the host ignored Range and is sending the whole part: stop reading it.
        this.stats.requests++; this.stats.rangeRequests++;
        this.probeNote = 'HTTP ' + res.status;
        try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (e) { /* ignore */ }
        this.mode = 'blocks'; this.rangeOk = false;
      }
    } catch (e) {
      if (gen !== this.gen) return;
      this.mode = 'blocks'; this.rangeOk = false; this.probeNote = String(e && e.message || e);
    } finally {
      if (gen === this.gen) { this.active--; for (let i = 0; i < PROBE_BLOCKS; i++) this.inflight.delete(i); this.stats.lastMs = this.now() - t0; this.stats.sumMs += this.stats.lastMs; this.onChange(); }
    }
  }
  // Wait until bytes [off, off+len) are present (used for the header only).
  async ensure(off, len) {
    for (;;) {
      const need = [];
      for (let b = Math.floor(off / BLOCK), e = Math.floor((off + len - 1) / BLOCK); b <= e; b++) if (!this.blocks.has(b)) need.push(b);
      if (!need.length) return;
      for (const b of need) if (this.failed.get(b) >= 3) throw new Error('블록 ' + b + '을 받지 못했습니다');
      this.pump(need, new Set(need));
      await new Promise((r) => { const prev = this.onChange; this.onChange = () => { this.onChange = prev; prev(); r(); }; });
    }
  }
  // need: block indices in priority order; needSet: same as a Set (for merging neighbours).
  // frame: the call carries the whole current list (once per frame). It is kept, so that a finished request starts the next
  // one at once instead of at the next frame, and requests whose blocks have dropped off the list for CANCEL_MS
  // in a row are cancelled (3D Tiles renderers do the same: a priority queue re-sorted per frame, unused requests aborted).
  pump(need, needSet, frame) {
    if (this.mode === 'probe') return;
    if (frame) {
      this.queue = need; this.queueSet = needSet; this.pumpN++;
      for (const r of this.reqs) {
        let listed = false; for (let i = r.b; i <= r.e; i++) if (needSet.has(i)) { listed = true; break; }
        if (listed) r.seen = this.now();
        else if (!r.again && this.now() - r.seen >= CANCEL_MS && this.now() - r.t0 < 0.7 * this.typicalMs()) r.cancel();   // nearly done, or cancelled once already and wanted back: let it land
      }
    }
    this._start(need, needSet);
  }
  typicalMs() { return this.stats.requests ? this.stats.sumMs / this.stats.requests : 1e9; }
  _start(need, needSet) {
    for (let i = 0; i < need.length && this.active < this.maxInFlight; i++) {
      const b = need[i];
      if (b >= this.nblocks || this.blocks.has(b) || this.inflight.has(b) || (this.failed.get(b) || 0) >= 3) continue;
      let e = b, b0 = b;
      if (this.mode !== 'range') { b0 = b - b % this.fileBlocks; e = Math.min(b0 + this.fileBlocks, this.nblocks) - 1; }
      if (this.mode === 'range') {
        while (e - b + 1 < this.maxMerge && e + 1 < this.nblocks && (e + 1) % PART_BLOCKS !== 0 && needSet.has(e + 1) && !this.blocks.has(e + 1) && !this.inflight.has(e + 1)) e++;
      }
      const again = this.cancelledBlocks.has(b0); if (again) { this.cancelledBlocks.delete(b0); this.stats.refetched++; }
      this._fetch(b0, e, again);
    }
  }
  async _fetch(b, e, again) {
    const gen = this.gen, t0 = this.now(), ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const req = { b, e, t0, again: !!again, seen: t0, cancelled: false, cancel: () => { if (req.cancelled) return; req.cancelled = true; if (ctrl) ctrl.abort(); } };
    this.reqs.add(req);
    this.active++; if (this.active > this.stats.peakActive) this.stats.peakActive = this.active; for (let i = b; i <= e; i++) this.inflight.add(i);
    try {
      await this._delay();
      let buf;
      if (this.mode === 'range' && this.bin) {
        const part = Math.floor(b / PART_BLOCKS), p0 = part * PART_BLOCKS * BLOCK, s0 = b * BLOCK - p0, e0 = Math.min((e + 1) * BLOCK, this.fileSize) - p0;
        const res = await this.fetchFn(this.base + 's' + part + '.bin', this._opts({ headers: { Range: 'bytes=' + s0 + '-' + (e0 - 1) } }, ctrl && ctrl.signal));
        if (res.status !== 206) { try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (x) { /* ignore */ } throw new Error('Range 응답이 HTTP ' + res.status); }
        buf = new Uint8Array(await res.arrayBuffer());
        if (buf.length !== e0 - s0) throw new Error('Range 응답 길이가 다릅니다');
        if (gen !== this.gen) return;
        this.stats.rangeRequests++; this.stats.mergedBlocks += e - b + 1;
        for (let i = b; i <= e; i++) this.blocks.set(i, buf.subarray((i - b) * BLOCK, Math.min((i - b + 1) * BLOCK, buf.length)));
      } else if (this.mode === 'range') {
        const part = Math.floor(b / PART_BLOCKS), p0 = part * PART_BLOCKS * BLOCK, psize = Math.min(this.fileSize - p0, PART_BLOCKS * BLOCK);
        const s0 = b * BLOCK - p0, e0 = Math.min((e + 1) * BLOCK, this.fileSize) - p0, sp = b64span(s0, e0, psize);
        const res = await this.fetchFn(this.base + 's' + part + '.txt', this._opts({ headers: { Range: 'bytes=' + sp.cs + '-' + (sp.ce - 1) } }, ctrl && ctrl.signal));
        if (res.status !== 206) { try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (x) { /* ignore */ } throw new Error('Range 응답이 HTTP ' + res.status); }
        const txt = new Uint8Array(await res.arrayBuffer());
        if (txt.length !== sp.ce - sp.cs) throw new Error('Range 응답 길이가 다릅니다');
        if (gen !== this.gen) return;
        buf = b64decode(txt).subarray(sp.skip, sp.skip + e0 - s0);
        if (buf.length !== e0 - s0) throw new Error('Range 응답을 풀고 보니 길이가 다릅니다');
        this.stats.chars += txt.length; this.stats.rangeRequests++; this.stats.mergedBlocks += e - b + 1;
        for (let i = b; i <= e; i++) this.blocks.set(i, buf.subarray((i - b) * BLOCK, Math.min((i - b + 1) * BLOCK, buf.length)));
      } else {
        const res = await this.fetchFn(this.base + this.dir + String(b / this.fileBlocks).padStart(3, '0') + (this.bin ? '.bin' : '.txt'), this._opts({}, ctrl && ctrl.signal));
        if (!res.ok) throw new Error('블록 파일 응답이 HTTP ' + res.status);
        const txt = new Uint8Array(await res.arrayBuffer());
        if (gen !== this.gen) return;
        buf = this.bin ? txt : b64decode(txt);
        if (buf.length !== Math.min((e + 1) * BLOCK, this.fileSize || Infinity) - b * BLOCK && (e + 1 < this.nblocks || this.fileSize)) throw new Error('블록 파일 길이가 다릅니다 (' + buf.length + ')');
        if (!this.bin) this.stats.chars += txt.length; this.stats.blockRequests++;
        for (let i = b; i <= e; i++) this.blocks.set(i, buf.subarray((i - b) * BLOCK, Math.min((i - b + 1) * BLOCK, buf.length)));
      }
      this.stats.requests++; this.stats.bytes += buf.length;
    } catch (err) {
      if (gen !== this.gen) return;
      if (req.cancelled) { this.stats.cancelled++; this.cancelledBlocks.add(b); return; }
      if (this.mode === 'range' && !this.bin && ++this.rangeFails >= 2) {
        // Range worked for the first read but not now: carry on with the block files
        this.mode = 'blocks'; this.rangeOk = false; this.probeNote = String(err && err.message || err); this.failed.clear();
      } else
      for (let i = b; i <= e; i++) { const n = (this.failed.get(i) || 0) + 1; this.failed.set(i, n); if (n === 3) this.onError('블록 ' + i + ' 받기 실패: ' + (err && err.message || err)); }
    } finally {
      this.reqs.delete(req);
      if (gen === this.gen) {
        this.active--; for (let i = b; i <= e; i++) this.inflight.delete(i);
        if (!req.cancelled) { this.stats.lastMs = this.now() - t0; this.stats.sumMs += this.stats.lastMs; }
        this._start(this.queue, this.queueSet);   // the next request goes out now, not at the next frame
        this.onChange();
      }
    }
  }
  // Blocks fetched and never read by a tile or page decode (bytes that were not needed after all).
  get unusedBytes() { let n = 0; for (const [b, blk] of this.blocks) if (!this.used.has(b)) n += blk.length; return n; }
  // Forget everything that was fetched (for watching the stream again). Responses still in flight are dropped.
  reset(mode, cacheMode) {
    this.gen++; for (const r of this.reqs) r.cancel(); this.reqs.clear(); this.blocks.clear(); this.inflight.clear(); this.failed.clear(); this.active = 0; this.queue = []; this.queueSet = new Set(); this.used.clear(); this.cancelledBlocks.clear();
    this.stats = { requests: 0, bytes: 0, chars: 0, rangeRequests: 0, blockRequests: 0, mergedBlocks: 0, lastMs: 0, sumMs: 0, cancelled: 0, refetched: 0, peakActive: 0 };
    if (mode) this.mode = mode; this.cacheMode = cacheMode;
  }
}

// ---------------------------------------------------------------- deflate and header
export async function inflateRaw(u8) {
  const ds = new DecompressionStream('deflate-raw');
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer());
}
export function parseHeader(raw) {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const jl = dv.getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + jl)));
  let p = 4 + jl, fileSize = 0;
  const take = (Type, n) => { const bytes = n * Type.BYTES_PER_ELEMENT, a = new Type(raw.slice(p, p + bytes).buffer); p += bytes; return a; };
  const TX = meta.tex, NM = TX.mips, G0 = TX.size / TX.page;
  const assets = meta.assets.map((m, ai) => {
    const n = m.tiles, offset = take(Uint32Array, n), length = take(Uint32Array, n), error = take(Float32Array, n), cds = take(Float32Array, n), u16 = take(Uint16Array, n * 10), u8 = take(Uint8Array, n * 2);
    p += (-(n * 2)) & 3;
    const pgrid = []; let cells = 0;
    for (let k = 0; k < NM; k++) { const w = G0 >> k; pgrid.push(take(Uint16Array, w * w)); cells += w * w; }
    p += (-(cells * 2)) & 3;
    const np = m.pages, poff = take(Uint32Array, np), plen = take(Uint32Array, np);
    const A = { index: ai, name: m.name, n, min: m.min, step: m.step, tris: m.tris, verts: m.verts, texel: m.texel, offset, length, error, cds,
      firstChild: new Uint16Array(n), vcount: new Uint16Array(n), tcount: new Uint16Array(n), vbytes: new Uint16Array(n),
      lo: new Float32Array(n * 3), hi: new Float32Array(n * 3), childCount: new Uint8Array(n), level: new Uint8Array(n),
      state: new Uint8Array(n), wantFrame: new Int32Array(n).fill(-1), wantPrio: new Float32Array(n), vbuf: new Array(n), ibuf: new Array(n), raw: new Array(n),
      mt: new Uint8Array(n), plist: new Array(n),
      loaded: 0, gpuBytes: 0, maxLevel: 0, payloadBytes: 0,
      // texture pages
      np, pgrid, poff, plen, pmip: new Uint8Array(np), px: new Uint8Array(np), py: new Uint8Array(np) };
    for (let i = 0; i < n; i++) {
      A.firstChild[i] = u16[i * 10]; A.vcount[i] = u16[i * 10 + 1]; A.tcount[i] = u16[i * 10 + 2]; A.vbytes[i] = u16[i * 10 + 3];
      for (let k = 0; k < 3; k++) { A.lo[i * 3 + k] = m.min[k] + u16[i * 10 + 4 + k] * m.step[k]; A.hi[i * 3 + k] = m.min[k] + u16[i * 10 + 7 + k] * m.step[k]; }
      A.childCount[i] = u8[i * 2]; A.level[i] = u8[i * 2 + 1]; if (A.level[i] > A.maxLevel) A.maxLevel = A.level[i];
      fileSize = Math.max(fileSize, offset[i] + length[i]);
    }
    for (let k = 0; k < NM; k++) { const w = G0 >> k, g = pgrid[k]; for (let c = 0; c < w * w; c++) if (g[c]) { const o = g[c] - 1; A.pmip[o] = k; A.px[o] = c % w; A.py[o] = (c / w) | 0; } }
    for (let o = 0; o < np; o++) fileSize = Math.max(fileSize, poff[o] + plen[o]);
    return A;
  });
  for (let i = 0; i < assets.length; i++) { const dm = meta.assets[i].detail; if (dm && dm.b64) { const t = atob(dm.b64), u = new Uint8Array(t.length); for (let k = 0; k < t.length; k++) u[k] = t.charCodeAt(k); assets[i].detail = u; } }
  const instances = meta.instances.map((it, i) => { const A = assets[it.asset]; return { index: i, asset: A, pos: it.pos, rot: it.rot, scale: it.scale,
    model: modelMat(it.pos, it.rot, it.scale), cos: Math.cos(it.rot), sin: Math.sin(it.rot), draws: [], drawStart: 0, fallback: 0, visible: false,
    g: new Float32Array(A.n), gf: new Int32Array(A.n).fill(-9) }; });
  let fullTris = 0, tiles = 0, pages = 0; for (const it of instances) fullTris += it.asset.tris; for (const a of assets) { tiles += a.n; pages += a.np; }
  return { meta, assets, instances, fileSize, ground: meta.ground, fullTris, tiles, pages, tex: TX };
}
export async function loadScene(store) {
  if (store.mode === 'probe') await store.probe();
  await store.ensure(0, HEADER_GUESS);   // the index is about 125 KB: ask for its likely blocks at once, not the first 16 bytes and then the rest
  const pre = store.slice(0, 16), magic = new TextDecoder().decode(pre.subarray(0, 8));
  if (magic !== 'TSGW0002') throw new Error('장면 파일 머리말이 다릅니다: ' + magic);
  const dv = new DataView(pre.buffer), zlen = dv.getUint32(8, true), rawLen = dv.getUint32(12, true);
  await store.ensure(16, zlen);
  const raw = await inflateRaw(store.slice(16, zlen));
  if (raw.length !== rawLen) throw new Error('장면 색인 길이가 다릅니다');
  const scene = parseHeader(raw); scene.headerBytes = 16 + zlen;
  store.setFileSize(scene.fileSize);
  return scene;
}
// A tile's inflated bytes: [u16 list length][u8 list mip][u8 0][u16 n][n x u16 page id] then the two codec streams.
export function splitTile(raw) {
  const tl = raw[0] | (raw[1] << 8), n = raw[4] | (raw[5] << 8), pages = new Uint16Array(n);
  for (let i = 0; i < n; i++) pages[i] = raw[6 + 2 * i] | (raw[7 + 2 * i] << 8);
  return { mt: raw[2], pages, body: raw.subarray(2 + tl) };
}
// Decode one tile's codec bytes into the two (GPU-mapped or plain) byte arrays.
export function decodeTileInto(body, vcount, tcount, vbytes, vdst, idst) {
  MeshoptDecoder.decodeVertexBuffer(vdst, vcount, VSTRIDE, body.subarray(0, vbytes));
  MeshoptDecoder.decodeIndexBuffer(idst, tcount * 3, 2, body.subarray(vbytes));
}

// ---------------------------------------------------------------- page lists known up front
// Each tile's list of texture pages, shipped with the page (deflated, base64) so that the pages a view needs are known from the
// index in the same frame as its tiles, the way a 3D Tiles renderer knows a tile's content from tileset.json before fetching it.
export async function applyLists(scene, b64) {
  if (!b64) return false;
  const t = atob(b64), z = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) z[i] = t.charCodeAt(i);
  const u = await inflateRaw(z); let p = 0;
  for (const A of scene.assets) for (let k = 0; k < A.n; k++) {
    const n = u[p + 2] | (u[p + 3] << 8), ids = new Uint16Array(n);
    for (let i = 0; i < n; i++) ids[i] = u[p + 4 + 2 * i] | (u[p + 5 + 2 * i] << 8);
    A.mt[k] = u[p]; A.plist[k] = ids; p += 4 + 2 * n;
  }
  if (p !== u.length) throw new Error('page lists do not match the index');
  return true;
}
// Measurement without a GPU: stands in for Textures with the same request rules (coarse mips pinned, pages from the lists),
// marks a page resident once its bytes are here. No decode, no atlas, no feedback.
export class PageProbe {
  constructor({ scene, store, slots }) {
    this.scene = scene; this.store = store; const T = scene.tex; this.T = T; this.NM = T.mips; this.G0 = T.size / T.page; this.nslots = slots;
    this.frame = 0; this.wants = []; this.disabled = false; this.busy = false; this.quiet = 0;
    this.stats = { resident: 0, missing: 0, needed: 0, full: false, peakNeeded: 0, bytes: 0 };
    for (const A of scene.assets) { A.pstate = new Uint8Array(A.np); A.pwant = new Int32Array(A.np).fill(-1); A.plast = new Int32Array(A.np).fill(-1e9); A.pprio = new Float32Array(A.np); }
  }
  begin(frame) {
    this.frame = frame; this.wants.length = 0; this.stats.missing = 0;
    const top = Math.max(0, Math.round(Math.log2(this.T.size / 512)));
    for (const A of this.scene.assets) for (let o = 0; o < A.np; o++) if (A.pmip[o] >= top) this.predict(A, o, true);
  }
  predict(A, o, pinned) {
    if (A.pwant[o] === this.frame) return; A.pwant[o] = this.frame;
    if (A.pstate[o] === P_RESIDENT) return;
    if (!pinned && this.stats.resident + this.stats.missing >= 0.75 * this.nslots) return;
    this.stats.missing++; A.pprio[o] = (pinned ? 1e9 : 0) + A.pmip[o] * 1e6; this.wants.push(A.index * 65536 + o);
  }
  request(need, needSet) {
    const assets = this.scene.assets, store = this.store;
    this.wants.sort((a, b) => assets[b >> 16].pprio[b & 65535] - assets[a >> 16].pprio[a & 65535]);
    for (const k of this.wants) {
      const A = assets[k >> 16], o = k & 65535, off = A.poff[o], len = A.plen[o];
      if (store.hasRange(off, len)) { store.slice(off, len); A.pstate[o] = P_RESIDENT; this.stats.resident++; this.stats.bytes += len; continue; }
      for (let b = Math.floor(off / BLOCK), e = Math.floor((off + len - 1) / BLOCK); b <= e; b++) if (!store.has(b) && !needSet.has(b)) { needSet.add(b); need.push(b); }
    }
  }
  upload() { return 0; }
}

// ---------------------------------------------------------------- virtual texture
// Every scan keeps its 8K atlas as 256 px pages in mips 0..5. A page is one WebP image (colour on top, quarter-size normal x|y below).
// Pages live in two shared atlas textures; a small page table per scan (32x32 with mips) says where the best loaded page for a cell is.
// Which pages are needed comes from the geometry: every tile carries the list of pages it touches.
const P_NONE = 0, P_DECODING = 1, P_DECODED = 2, P_RESIDENT = 3, P_FAILED = 4;
export const FB_KEEP = 32, FB_SCALE = 8, FB_QUIET = 16;   // feedback: images a page stays wanted for, size reduction, images without news before the view counts as settled
export class Textures {
  constructor({ device, scene, store, slots = 14, mode = 'raw', decode, copy, release, now, onError }) {
    this.device = device; this.scene = scene; this.store = store; this.S = slots; this.nslots = slots * slots;
    this.decode = decode; this.copy = copy; this.release = release || (() => {}); this.now = now || (() => performance.now()); this.onError = onError || (() => {});
    const T = scene.tex; this.T = T; this.NM = T.mips; this.G0 = T.size / T.page;
    this.cw = T.w; this.ch = T.page + 2 * T.gutter;   // normal: x, y, z grey at full resolution, one array layer each, same slot grid as the colour
    // Atlases hold block-compressed pages (see enc.js): colour BC1 or ETC2, normal as two octahedral channels in BC5 or EAC RG11,
    // and a small table with each slot's octahedral pole. Pages are encoded on the GPU from the decoded WebP in batches.
    this.mode = mode; const F = ENC_FORMATS[mode]; this.F = F;
    const use = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    this.color = device.createTexture({ size: [slots * this.cw, slots * this.ch], format: F.color, usage: use });
    this.normal = device.createTexture({ size: [slots * this.cw, slots * this.ch], format: F.normal, usage: use });
    this.poles = device.createTexture({ size: [slots, slots], format: 'r32uint', usage: use });
    this.enc = new PageEncoder({ device, mode, w: this.cw, h: T.h, nstride: T.nstride, layers: Math.round(4 * (256 / T.page) ** 2) });
    this.atlasBytes = slots * slots * this.cw * this.ch * (F.bppColor + F.bppNormal) / 8;
    this.gpuBytes = this.atlasBytes + this.cw * T.h * 4 * this.enc.layers + (this.enc.cLayerBytes + this.enc.nLayerBytes) * this.enc.layers + slots * slots * 4;
    this.slotPage = new Int32Array(this.nslots).fill(-1); this.free = []; for (let i = this.nslots - 1; i >= 0; i--) this.free.push(i);
    for (const A of scene.assets) {
      A.pstate = new Uint8Array(A.np); A.pslot = new Int16Array(A.np).fill(-1); A.plast = new Int32Array(A.np).fill(-1e9); A.pwant = new Int32Array(A.np).fill(-1);
      A.pprio = new Float32Array(A.np); A.psel = new Float32Array(A.np); A.pimg = new Array(A.np); A.pfail = new Uint8Array(A.np); A.pseen = new Int32Array(A.np).fill(-1e9); A.pcount = new Float32Array(A.np); A.pavg = new Float32Array(A.np); A.pever = new Uint8Array(A.np);
      A.table = device.createTexture({ size: [this.G0, this.G0], mipLevelCount: this.NM, format: 'rgba8uint', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      A.tcpu = []; for (let m = 0; m < this.NM; m++) A.tcpu.push(new Uint8Array((this.G0 >> m) * (this.G0 >> m) * 4));
      A.tableDirty = true; this.gpuBytes += this.G0 * this.G0 * 4 * 4 / 3;
    }
    this.frame = 0; this.gen = 0; this.fbGen = 0; this.quiet = 0; this.centre = null; this.wants = []; this.cand = []; this.ready = []; this.decoding = 0; this.maxDecode = Math.round(6 * 256 / T.page); this.maxUploadPages = Math.round(8 * (256 / T.page) ** 2); this.disabled = false; this.failures = 0;
    this.stats = { resident: 0, pagesLoaded: 0, bytes: 0, decodeMs: 0, uploadMs: 0, uploads: 0, evictions: 0, missing: 0, needed: 0, full: false, peakNeeded: 0, samples: 0, sharpShare: 1, magShare: 0 };
    this._tables();
  }
  // What the screen asked for: a small image read back from the GPU. Each sample names the page and mip its pixel wanted:
  // r = page x, g = page y, b = mip | scan << 4 (mip 15: nothing), a = 128 when the next coarser page is blended in as well | 64 when texels are already larger than a pixel.
  // Occluded surfaces, back faces and the mip of every pixel are accounted for, which a per-tile estimate cannot do.
  feedback(d, w, h, bpr) {
    const gen = ++this.fbGen, assets = this.scene.assets, NM = this.NM, G0 = this.G0, old = gen - FB_KEEP;
    let samples = 0, sharp = 0, mag = 0, fresh = 0;
    for (let y = 0; y < h; y++) {
      let i = y * bpr;
      for (let x = 0; x < w; x++, i += 4) {
        const b = d[i + 2], m = b & 15; if (m === 15 || m >= NM) continue;
        const A = assets[b >> 4], f = d[i + 3]; if (!A) continue;
        const wm = G0 >> m, px = d[i] & (wm - 1), py = d[i + 1] & (wm - 1); samples++; if (f & 64) mag++;
        const j = (py * wm + px) * 4, e = A.tcpu[m]; if (e[j + 3] && e[j + 2] === m) sharp++;
        let o = A.pgrid[m][py * wm + px] - 1;
        if (o >= 0) { if (A.pseen[o] !== gen) { if (A.pseen[o] <= old) fresh++; A.pseen[o] = gen; A.pcount[o] = 0; } A.pcount[o]++; }
        if ((f & 128) && m + 1 < NM) {
          o = A.pgrid[m + 1][(py >> 1) * (wm >> 1) + (px >> 1)] - 1;
          if (o >= 0) { if (A.pseen[o] !== gen) { if (A.pseen[o] <= old) fresh++; A.pseen[o] = gen; A.pcount[o] = 0; } A.pcount[o]++; }
        }
      }
    }
    const ci = (h >> 1) * bpr + (w >> 1) * 4, cb = d[ci + 2];
    this.centre = (cb & 15) !== 15 ? { asset: cb >> 4, mip: cb & 15, x: d[ci], y: d[ci + 1], mag: !!(d[ci + 3] & 64) } : null;
    const st = this.stats; st.samples = samples; st.sharpShare = samples ? sharp / samples : 1; st.magShare = samples ? mag / samples : 0;
    this.quiet = fresh ? 0 : this.quiet + 1;
    // screen share of each page, smoothed over the jittered images: this decides who keeps a slot when the atlas is full
    for (const A of assets) { const seen = A.pseen, cnt = A.pcount, avg = A.pavg; for (let o = 0; o < A.np; o++) avg[o] += ((seen[o] === gen ? cnt[o] : 0) - avg[o]) * 0.25; }
  }
  // Pages wanted now: what a recent feedback image asked for, and the two coarsest mips of every scan (5 pages), which are
  // what a surface shows until its own page has arrived. Nothing in between is fetched: that would be bytes for a moment's use.
  begin(frame) {
    this.frame = frame; this.wants.length = 0; const st = this.stats; st.missing = 0;
    const old = this.fbGen - FB_KEEP, top = Math.max(0, Math.round(Math.log2(this.T.size / 512))), cand = this.cand; cand.length = 0;
    for (const A of this.scene.assets) for (let o = 0; o < A.np; o++) {
      const pinned = A.pmip[o] >= top;
      if (A.pseen[o] <= old && !pinned) continue;
      // a page that already has a slot keeps it unless another covers clearly more of the screen: twice the samples and 1.5 more.
      // Without that margin, pages that only a pixel or two touch trade places for ever at the limit (seen: 933 decodes for a 169-page view).
      const held = A.pstate[o] !== P_NONE && A.pstate[o] !== P_FAILED;   // has a slot or is on its way to one
      A.psel[o] = pinned ? 1e9 : A.pavg[o] * (1 + 0.25 * A.pmip[o]) * (held ? 2 : 1) + (held ? 1.5 : 0);
      A.pprio[o] = (pinned ? 1e9 : 0) + A.pmip[o] * 1e6 + A.pavg[o];   // fetch and upload order: coarse first
      cand.push(A.index * 65536 + o);
    }
    st.needed = cand.length; st.full = cand.length > this.nslots;
    if (st.full) { const as = this.scene.assets; cand.sort((a, b) => as[b >> 16].psel[b & 65535] - as[a >> 16].psel[a & 65535]); cand.length = this.nslots; }
    for (const k of cand) {
      const A = this.scene.assets[k >> 16], o = k & 65535; A.plast[o] = frame;
      if (A.pstate[o] !== P_RESIDENT && A.pstate[o] !== P_FAILED) { st.missing++; if (A.pstate[o] === P_NONE) this.wants.push(k); }
    }
  }
  // A page the drawn geometry will sample, from the tile's own page list and its distance (no feedback image needed yet).
  // Asked for in the same round as the tile, so a new view does not wait for feedback to find its pages a few at a time.
  predict(A, o) {
    if (A.pwant[o] === this.frame) return; A.pwant[o] = this.frame;
    if (A.pstate[o] === P_RESIDENT || A.pstate[o] === P_FAILED) { A.plast[o] = this.frame; return; }
    if (this.stats.resident + this.stats.missing >= 0.75 * this.nslots) return;   // keep room for what the screen asks for
    A.plast[o] = this.frame; this.stats.missing++;
    if (A.pstate[o] === P_NONE) { A.pprio[o] = A.pmip[o] * 1e6; this.wants.push(A.index * 65536 + o); }
  }
  // Add the blocks of wanted pages to the request list (coarse mips first); start decoding pages whose bytes are here.
  request(need, needSet) {
    const st = this.stats; if (st.needed > st.peakNeeded) st.peakNeeded = st.needed;
    if (this.disabled || !this.wants.length) return;
    const assets = this.scene.assets, store = this.store;
    this.wants.sort((a, b) => assets[b >> 16].pprio[b & 65535] - assets[a >> 16].pprio[a & 65535]);
    for (const k of this.wants) {
      const A = assets[k >> 16], o = k & 65535; if (A.pstate[o] !== P_NONE) continue;
      const off = A.poff[o], len = A.plen[o];
      if (store.hasRange(off, len)) { if (this.decoding < this.maxDecode) this._decode(A, o); continue; }
      for (let b = Math.floor(off / BLOCK), e = Math.floor((off + len - 1) / BLOCK); b <= e; b++) if (!store.has(b) && !needSet.has(b)) { needSet.add(b); need.push(b); }
    }
  }
  async _decode(A, o) {
    const gen = this.gen, t0 = this.now(); A.pstate[o] = P_DECODING; this.decoding++;
    try {
      const img = await this.decode(this.store.slice(A.poff[o], A.plen[o]));
      if (gen !== this.gen) { this.release(img); return; }
      A.pimg[o] = img; A.pstate[o] = P_DECODED; this.ready.push(A.index * 65536 + o); this.stats.decodeMs += this.now() - t0;
    } catch (e) {
      if (gen !== this.gen) return;
      A.pstate[o] = ++A.pfail[o] >= 2 ? P_FAILED : P_NONE;
      if (++this.failures === 3) { this.disabled = true; this.onError('텍스처 페이지를 풀지 못해서 텍스처 없이 그립니다: ' + (e && e.message || e)); }
    } finally { if (gen === this.gen) { this.decoding--; this.store.onChange(); } }
  }
  _slot() {
    if (this.free.length) return this.free.pop();
    // evict the page that has gone unused the longest; never one that this view needs
    const assets = this.scene.assets; let best = -1, bestLast = this.frame - 1;
    for (let s = 0; s < this.nslots; s++) { const k = this.slotPage[s]; if (k < 0) continue; const last = assets[k >> 16].plast[k & 65535]; if (last < bestLast) { bestLast = last; best = s; } }
    if (best < 0) return -1;
    const k = this.slotPage[best], A = assets[k >> 16], o = k & 65535;
    A.pstate[o] = P_NONE; A.pslot[o] = -1; A.tableDirty = true; this.slotPage[best] = -1; this.stats.evictions++; this.stats.resident--;
    return best;
  }
  // Copy decoded pages into the atlases, at most budgetMs of main-thread time per call, then refresh the page tables.
  upload(budgetMs) {
    const assets = this.scene.assets, t0 = this.now(); let n = 0;
    if (this.ready.length) {
      this.ready.sort((a, b) => assets[a >> 16].pprio[a & 65535] - assets[b >> 16].pprio[b & 65535]);
      const E = this.enc, targets = [];
      while (this.ready.length) {
        // one batch: up to E.layers pages copied into the staging layers, then encoded and copied into their slots in one submit
        targets.length = 0; const keys = [];
        while (this.ready.length && targets.length < E.layers) {
          const k = this.ready.pop(), A = assets[k >> 16], o = k & 65535, img = A.pimg[o]; A.pimg[o] = undefined;
          const s = A.plast[o] >= this.frame - 30 ? this._slot() : -1;   // a page nobody has wanted for a while is dropped
          if (s < 0) { this.release(img); A.pstate[o] = P_NONE; if (A.plast[o] >= this.frame - 30) this.stats.full = true; continue; }
          try {
            this.copy(img, 0, 0, E.staging, 0, 0, this.cw, this.T.h, targets.length);
            const sx = s % this.S, sy = (s / this.S) | 0;
            targets.push({ x: sx * this.cw, y: sy * this.ch, sx, sy }); keys.push([k, s]);
          } catch (e) {
            this.free.push(s); A.pstate[o] = P_FAILED;
            if (++this.failures === 3) { this.disabled = true; this.onError('텍스처 페이지를 GPU에 올리지 못해서 텍스처 없이 그립니다: ' + (e && e.message || e)); }
          }
          this.release(img);
        }
        if (targets.length) {
          E.run(targets.length, targets, this.color, this.normal, this.poles);
          for (const [k, s] of keys) {
            const A = assets[k >> 16], o = k & 65535;
            A.pstate[o] = P_RESIDENT; A.pslot[o] = s; this.slotPage[s] = k; A.tableDirty = true;
            this.stats.resident++; this.stats.uploads++; if (!A.pever[o]) { A.pever[o] = 1; this.stats.pagesLoaded++; this.stats.bytes += A.plen[o]; }
          }
          n += targets.length;
        }
        // GPU encode work per frame is capped by page count, since the CPU clock cannot see it
        if (this.now() - t0 > budgetMs || n >= this.maxUploadPages) break;
      }
      this.stats.uploadMs += this.now() - t0;
    }
    this._tables();
    return n;
  }
  // Page table entry for a cell at mip m: [slot x, slot y, mip of the page found there, 255], falling back to coarser mips.
  _tables() {
    for (const A of this.scene.assets) {
      if (!A.tableDirty) continue; A.tableDirty = false;
      for (let m = this.NM - 1; m >= 0; m--) {
        const w = this.G0 >> m, a = A.tcpu[m], g = A.pgrid[m], up = m + 1 < this.NM ? A.tcpu[m + 1] : null;
        for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4, o = g[y * w + x] - 1;
          if (o >= 0 && A.pstate[o] === P_RESIDENT) { const s = A.pslot[o]; a[i] = s % this.S; a[i + 1] = (s / this.S) | 0; a[i + 2] = m; a[i + 3] = 255; }
          else if (up) { const j = ((y >> 1) * (w >> 1) + (x >> 1)) * 4; a[i] = up[j]; a[i + 1] = up[j + 1]; a[i + 2] = up[j + 2]; a[i + 3] = up[j + 3]; }
          else { a[i] = a[i + 1] = a[i + 2] = a[i + 3] = 0; }
        }
        this.device.queue.writeTexture({ texture: A.table, mipLevel: m }, a, { bytesPerRow: w * 4 }, [w, w]);
      }
    }
  }
  // Mip of the page that is shown where mip m of cell (x, y) was wanted (-1: nothing loaded yet).
  shownMip(A, m, x, y) { const j = (y * (this.G0 >> m) + x) * 4, a = A.tcpu[m]; return a[j + 3] ? a[j + 2] : -1; }
  // still learning what the view needs: the feedback images have not gone a full round without naming a new page
  get learning() { return !this.disabled && this.quiet < FB_QUIET; }
  get busy() { return this.decoding > 0 || this.ready.length > 0; }
  reset() {
    this.gen++; for (const A of this.scene.assets) {
      for (let o = 0; o < A.np; o++) if (A.pimg[o]) { this.release(A.pimg[o]); A.pimg[o] = undefined; }
      A.pstate.fill(0); A.pslot.fill(-1); A.plast.fill(-1e9); A.pwant.fill(-1); A.pfail.fill(0); A.pseen.fill(-1e9); A.pavg.fill(0); A.pcount.fill(0); A.pever.fill(0); A.tableDirty = true;
    }
    this.slotPage.fill(-1); this.free.length = 0; for (let i = this.nslots - 1; i >= 0; i--) this.free.push(i);
    this.ready.length = 0; this.decoding = 0; this.disabled = false; this.failures = 0;
    Object.assign(this.stats, { resident: 0, pagesLoaded: 0, bytes: 0, decodeMs: 0, uploadMs: 0, uploads: 0, evictions: 0, missing: 0, needed: 0, full: false, peakNeeded: 0, samples: 0, sharpShare: 1, magShare: 0 });
    this.quiet = 0; this.centre = null;
    this._tables();
  }
}

// ---------------------------------------------------------------- streaming world (LOD cut with geomorph, requests, decode)
export class World {
  constructor({ scene, store, device, tex, now, onError }) {
    this.scene = scene; this.store = store; this.device = device; this.tex = tex || null; this.now = now || (() => performance.now()); this.onError = onError || (() => {});
    this.frame = 0; this.inflating = 0; this.maxInflate = 8; this.ready = []; this.gen = 0;
    this.drawData = new Float32Array(4 * 1024); this.drawCount = 1;
    this.stats = { tilesLoaded: 0, gpuBytes: 0, payloadBytes: 0, decodeMs: 0, decodeCount: 0, inflateMs: 0, trisDrawn: 0, leafTris: 0, draws: 0, fallback: 0, wanted: 0, visibleInstances: 0, cutTiles: 0, maxLevelDrawn: 0, morphing: 0, texMissing: 0 };
  }
  _planes(inst, cam) {
    const m = mul4(cam.viewProj, inst.model), P = new Float32Array(20);
    const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
    const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
    const set = (k, a, b, s) => { const x = a[0] + s * b[0], y = a[1] + s * b[1], z = a[2] + s * b[2], w = a[3] + s * b[3], l = Math.hypot(x, y, z) || 1; P[k * 4] = x / l; P[k * 4 + 1] = y / l; P[k * 4 + 2] = z / l; P[k * 4 + 3] = w / l; };
    set(0, r3, r0, 1); set(1, r3, r0, -1); set(2, r3, r1, 1); set(3, r3, r1, -1); set(4, r3, r2, -1);
    return P;
  }
  // 0: outside even with the margin, 1: only inside the margin, 2: inside the frustum
  _frustum(A, t, P, marginK) {
    const lo = A.lo, hi = A.hi, i = t * 3; let res = 2;
    const diag = marginK * Math.hypot(hi[i] - lo[i], hi[i + 1] - lo[i + 1], hi[i + 2] - lo[i + 2]);
    for (let k = 0; k < 20; k += 4) {
      const d = P[k] * (P[k] > 0 ? hi[i] : lo[i]) + P[k + 1] * (P[k + 1] > 0 ? hi[i + 1] : lo[i + 1]) + P[k + 2] * (P[k + 2] > 0 ? hi[i + 2] : lo[i + 2]) + P[k + 3];
      if (d < -diag) return 0; if (d < 0) res = 1;
    }
    return res;
  }
  _dist(A, t, c) {
    const i = t * 3, dx = Math.max(A.lo[i] - c[0], 0, c[0] - A.hi[i]), dy = Math.max(A.lo[i + 1] - c[1], 0, c[1] - A.hi[i + 1]), dz = Math.max(A.lo[i + 2] - c[2], 0, c[2] - A.hi[i + 2]);
    return Math.hypot(dx, dy, dz);
  }
  _want(A, t, prio, wants, pre) {
    if (A.state[t] === READY || A.state[t] === FAILED) return;
    if (A.wantFrame[t] !== this.frame) { A.wantFrame[t] = this.frame; A.wantPrio[t] = prio; wants.push(A.index * 65536 + t); } else if (prio > A.wantPrio[t]) A.wantPrio[t] = prio;
    // the tile's texture pages go into the same round of requests (not prefetches: those may never be drawn)
    if (!pre && this._pc && this.tex && !this.tex.disabled) this._pages(A, t, this._pc, this._pK);
  }
  // Texture pages a tile will sample at this distance, from its page list (known from the start when the lists ship with the page).
  _pages(A, t, c, K) {
    const pl = A.plist[t], tex = this.tex; if (!pl) return;
    const NM = tex.NM, G0 = tex.G0, mt = A.mt[t];
    const nm = Math.round(Math.log2(Math.max(this._dist(A, t, c), 1e-6) / (K * A.texel)));   // texels per pixel, as a mip
    const m = Math.min(NM - 1, Math.max(mt, nm)), sh = m - mt, wl = G0 >> mt, wm = G0 >> m, grid = A.pgrid[m];
    for (let i = 0; i < pl.length; i++) { const id = pl[i], o = grid[((((id / wl) | 0) >> sh) * wm) + ((id % wl) >> sh)] - 1; if (o >= 0) tex.predict(A, o); }
  }
  _ahead(A, t, P, c, K, tau, prio, wants, budget) {
    const nch = A.childCount[t]; if (!nch || budget <= 0) return budget;
    const sse = A.error[t] / Math.max(this._dist(A, t, c), 1e-6) * K; if (sse <= tau) return budget;
    for (let ch = A.firstChild[t], f = ch + nch; ch < f && budget > 0; ch++) {
      if (this._frustum(A, ch, P, 0) === 0) continue;   // partly visible tiles too: at close range most of the cut touches the screen edge
      if (A.state[ch] === NONE) { this._want(A, ch, prio * 0.25 * Math.min(1, sse / prio), wants); budget--; }
      budget = this._ahead(A, ch, P, c, K, tau, prio * 0.25, wants, budget);
    }
    return budget;
  }
  // Request only: the cut another camera would draw, from the index alone (nothing is drawn, no state changes but wants).
  _wantView(cam, tau, wants, scale) {
    const ahead = this._aheadState;
    for (const inst of this.scene.instances) {
      const A = inst.asset, P = this._planes(inst, cam);
      if (this._frustum(A, 0, P, 0) === 0) continue;
      const dx = (cam.eye[0] - inst.pos[0]) / inst.scale, dy = (cam.eye[1] - inst.pos[1]) / inst.scale, dz = (cam.eye[2] - inst.pos[2]) / inst.scale;
      const c = [inst.cos * dx - inst.sin * dz, dy, inst.sin * dx + inst.cos * dz]; this._pc = c; this._pK = cam.K;
      if (A.state[0] === NONE) this._want(A, 0, 1e6 * scale, wants);
      ahead.budget = this._ahead(A, 0, P, c, cam.K, tau, 1e6 * scale, wants, ahead.budget);
      if (ahead.budget <= 0) break;
    }
    this._pc = null;
  }
  _draw(m, ds, level) {
    let n = this.drawCount++;
    if (n * 4 + 4 > this.drawData.length) { const a = new Float32Array(this.drawData.length * 2); a.set(this.drawData); this.drawData = a; }
    this.drawData[n * 4] = m; this.drawData[n * 4 + 1] = ds; this.drawData[n * 4 + 2] = level; this.drawData[n * 4 + 3] = 0;
  }
  // Choose what to draw for this camera and what to fetch next. tau is the allowed error in pixels, dtMs the time since the last call.
  // Geomorph: a tile's children first appear lying on the tile's own surface (morph 0) and slide to their own shape (morph 1) in
  // MORPH_MS; they may refine further only when that has finished. Coarsening runs the same thing backwards, finest level first.
  update(cam, tau, dtMs, opts) {
    this.frame++;
    const frame = this.frame, wants = [], st = this.stats, tex = this.tex, morphOn = !opts || opts.morph !== false, step = Math.max(0, Math.min(100, dtMs || 0)) / MORPH_MS;
    const hold = opts && opts.hold !== undefined ? opts.hold : -1;   // tests only: draw every tile at this morph value
    st.trisDrawn = 0; st.leafTris = 0; st.prefetch = 0; st.draws = 0; st.fallback = 0; st.visibleInstances = 0; st.cutTiles = 0; st.maxLevelDrawn = 0; st.morphing = 0;
    this.drawCount = 0; this._draw(1, 0, 0);   // record 0: the ground
    if (tex) tex.begin(frame);
    this._aheadState = { budget: AHEAD_MAX };
    for (const inst of this.scene.instances) {
      const A = inst.asset; inst.draws.length = 0; inst.drawStart = this.drawCount; inst.fallback = 0; inst.visible = false;
      const P = this._planes(inst, cam);
      if (this._frustum(A, 0, P, 0) === 0) continue;
      inst.visible = true; st.visibleInstances++;
      // camera in the asset's own space; screen error = error / distance * K (scale cancels)
      const dx = (cam.eye[0] - inst.pos[0]) / inst.scale, dy = (cam.eye[1] - inst.pos[1]) / inst.scale, dz = (cam.eye[2] - inst.pos[2]) / inst.scale;
      const c = [inst.cos * dx - inst.sin * dz, dy, inst.sin * dx + inst.cos * dz];
      const G = inst.g, GF = inst.gf, ahead = this._aheadState; this._pc = c; this._pK = cam.K;
      // root missing: ask for it and, in the same round, for the tiles below it that this view needs (their bounds and errors are in the header)
      if (A.state[0] !== READY) { this._want(A, 0, 1e30, wants); st.fallback++; ahead.budget = this._ahead(A, 0, P, c, cam.K, tau, 1e29, wants, ahead.budget); continue; }
      const visit = (t, m, ds, allow) => {   // m, ds: morph value and morph scale this tile is drawn with (set by its parent)
        const nch = A.childCount[t], dist = Math.max(this._dist(A, t, c), 1e-6); let late = false;
        if (nch) {
          const sse = A.error[t] / dist * cam.K, f = A.firstChild[t]; let want = false;
          if (sse > tau) {
            want = allow;
            for (let ch = f; ch < f + nch; ch++) {
              const vis = this._frustum(A, ch, P, 0.25);
              if (vis && A.state[ch] !== READY) {
                this._want(A, ch, vis === 2 ? sse : sse * 0.25, wants); if (vis === 2) { if (allow) late = true; want = false; }
                // skip ahead: the tree's bounds and errors are all in the header, so the tiles below a missing one that this view
                // will also need are known now. Ask for them in the same round (lower priority, coarse first) instead of one level per round trip.
                ahead.budget = this._ahead(A, ch, P, c, cam.K, tau, sse, wants, ahead.budget);
              }
            }
          } else if (sse > tau * PREFETCH && allow) {
            // prefetch: fetch the children before the error reaches the limit, so that refining never waits for the network
            // (they are asked for after everything that is needed now, and are not drawn until the error asks for them)
            for (let ch = f; ch < f + nch; ch++) if (A.state[ch] === NONE && this._frustum(A, ch, P, 0.25)) { this._want(A, ch, sse * 1e-3, wants, true); st.prefetch++; }
          }
          let g = G[t];
          if (GF[t] !== frame - 1) g = want ? 1 : 0;                       // was not on screen in the last frame: nothing to animate
          else if (want) g = morphOn ? Math.min(1, g + step * Math.min(4, Math.max(1, sse / (2 * tau)))) : 1;   // never a jump: large errors only slide faster (40 ms at the fastest)
          else if (g > 0) {
            let hold = false;
            for (let ch = f; ch < f + nch; ch++) {
              if (A.state[ch] !== READY) { if (this._frustum(A, ch, P, 0) === 2) { g = 0; break; } continue; }
              if (A.childCount[ch] && G[ch] > 0 && GF[ch] === frame - 1) hold = true;   // finer levels fold back first
            }
            if (g > 0 && !hold) g = morphOn ? Math.max(0, g - step) : 0;
          }
          G[t] = g; GF[t] = frame;
          if (g > 0) {
            if (g < 1 || !want) st.morphing++;
            const deeper = want && g >= 1, cs = A.cds[t];
            for (let ch = f; ch < f + nch; ch++) if (A.state[ch] === READY && this._frustum(A, ch, P, 0) === 2) visit(ch, g, cs, deeper);
            return;
          }
        }
        inst.draws.push(t); this._draw(hold >= 0 && A.level[t] > 0 ? hold : m, ds, A.level[t]);
        const tc = A.tcount[t]; st.trisDrawn += tc; st.draws++; st.cutTiles++; if (!nch) st.leafTris += tc;
        if (A.level[t] > st.maxLevelDrawn) st.maxLevelDrawn = A.level[t];
        if (late) { inst.fallback++; st.fallback++; }
      };
      visit(0, 1, 0, true);
      if (tex && !tex.disabled) for (const t of inst.draws) this._pages(A, t, c, cam.K);
      this._pc = null;
    }
    // where the camera is going (a fly-to's end, or the current motion carried on): ask for that cut too, below what this view needs.
    // CesiumJS does the same for flights (preloadFlightDestinations); games stream ahead of the player's motion.
    if (opts && opts.ahead) this._wantView(opts.ahead, tau, wants, 1e-3);
    // requests: highest screen error first, then texture pages (coarse mips first)
    const assets = this.scene.assets;
    wants.sort((a, b) => assets[b >> 16].wantPrio[b & 65535] - assets[a >> 16].wantPrio[a & 65535]);
    st.wanted = wants.length;
    const need = [], needSet = new Set();
    for (const w of wants) {
      const A = assets[w >> 16], t = w & 65535;
      if (A.state[t] !== NONE) continue;
      const off = A.offset[t], len = A.length[t];
      if (this.store.hasRange(off, len)) { if (this.inflating < this.maxInflate) this._inflate(A, t); continue; }
      for (let b = Math.floor(off / BLOCK), e = Math.floor((off + len - 1) / BLOCK); b <= e; b++) if (!this.store.has(b) && !needSet.has(b)) { needSet.add(b); need.push(b); }
    }
    if (tex) { tex.request(need, needSet); st.texMissing = tex.disabled ? 0 : tex.stats.missing; }
    this.store.pump(need, needSet, true);
    return st;
  }
  async _inflate(A, t) {
    const gen = this.gen; A.state[t] = INFLATING; this.inflating++;
    try {
      const t0 = this.now(), raw = await inflateRaw(this.store.slice(A.offset[t], A.length[t]));
      if (gen !== this.gen) return;
      this.stats.inflateMs += this.now() - t0;
      A.raw[t] = raw; A.state[t] = INFLATED; this.ready.push(A.index * 65536 + t);
    } catch (e) {
      if (gen !== this.gen) return;
      A.state[t] = FAILED; this.onError('타일 풀기 실패 (' + A.name + ' #' + t + '): ' + (e && e.message || e));
    } finally { if (gen === this.gen) { this.inflating--; this.store.onChange(); } }
  }
  // Decode inflated tiles straight into mapped GPU buffers, then copy decoded texture pages; at most budgetMs of main-thread time per call.
  upload(budgetMs) {
    const t0 = this.now(); let n = 0;
    if (this.ready.length) {
      const assets = this.scene.assets;
      this.ready.sort((a, b) => assets[a >> 16].wantPrio[a & 65535] - assets[b >> 16].wantPrio[b & 65535]);
      while (this.ready.length) {
        const w = this.ready.pop(), A = assets[w >> 16], t = w & 65535, raw = A.raw[t]; A.raw[t] = undefined;
        try {
          const vc = A.vcount[t], tc = A.tcount[t], isz = (tc * 6 + 3) & ~3, sp = splitTile(raw);
          let vb = null, ib = null;
          if (this.device) {
            vb = this.device.createBuffer({ size: vc * VSTRIDE, usage: GPUBufferUsage.VERTEX, mappedAtCreation: true });
            ib = this.device.createBuffer({ size: isz, usage: GPUBufferUsage.INDEX, mappedAtCreation: true });
            decodeTileInto(sp.body, vc, tc, A.vbytes[t], new Uint8Array(vb.getMappedRange()), new Uint8Array(ib.getMappedRange()));
            vb.unmap(); ib.unmap();
          } else decodeTileInto(sp.body, vc, tc, A.vbytes[t], new Uint8Array(vc * VSTRIDE), new Uint8Array(isz));   // measurement: same CPU work, no GPU
          A.vbuf[t] = vb; A.ibuf[t] = ib; A.mt[t] = sp.mt; A.plist[t] = sp.pages; A.state[t] = READY; A.loaded++; A.gpuBytes += vc * VSTRIDE + isz;
          this.stats.tilesLoaded++; this.stats.gpuBytes += vc * VSTRIDE + isz; this.stats.payloadBytes += A.length[t]; this.stats.decodeCount++;
        } catch (e) { A.state[t] = FAILED; this.onError('타일 디코드 실패 (' + A.name + ' #' + t + '): ' + (e && e.message || e)); }
        n++;
        if (this.now() - t0 > budgetMs) break;
      }
      this.stats.decodeMs += this.now() - t0;
    }
    if (this.tex) n += this.tex.upload(Math.max(1, budgetMs - (this.now() - t0)));
    return n;
  }
  get busy() { return this.inflating > 0 || this.ready.length > 0 || this.store.active > 0 || (!!this.tex && this.tex.busy); }
  // Nearest drawn tile box hit by a world-space ray: { point, inst, tile, t } or null. Tile-box accuracy.
  hit(o, d) {
    let best = Infinity, res = null;
    for (const inst of this.scene.instances) {
      const A = inst.asset, s = inst.scale, c = inst.cos, n = inst.sin;
      const ox = o[0] - inst.pos[0], oy = o[1] - inst.pos[1], oz = o[2] - inst.pos[2];
      const lo = [(c * ox - n * oz) / s, oy / s, (n * ox + c * oz) / s], ld = [(c * d[0] - n * d[2]) / s, d[1] / s, (n * d[0] + c * d[2]) / s];
      for (const t of inst.draws) {
        let t0 = 0, t1 = Infinity;
        for (let k = 0; k < 3; k++) {
          const a = A.lo[t * 3 + k], b = A.hi[t * 3 + k];
          if (Math.abs(ld[k]) < 1e-9) { if (lo[k] < a || lo[k] > b) { t0 = Infinity; break; } continue; }
          let x0 = (a - lo[k]) / ld[k], x1 = (b - lo[k]) / ld[k]; if (x0 > x1) { const y = x0; x0 = x1; x1 = y; }
          if (x0 > t0) t0 = x0; if (x1 < t1) t1 = x1; if (t0 > t1) break;
        }
        if (t0 <= t1 && t0 < best) { best = t0; res = { inst, tile: t, t: (t0 + t1) / 2 }; }
      }
    }
    if (res) res.point = [o[0] + d[0] * res.t, o[1] + d[1] * res.t, o[2] + d[2] * res.t];
    return res;
  }
  pick(o, d) { const h = this.hit(o, d); return h ? h.point : null; }
  // What the middle of the screen shows, for the readout: is the picture limited by the stream or by the scan itself?
  centre(cam) {
    const h = this.hit(cam.eye, cam.fwd); if (!h) return null;
    const A = h.inst.asset, t = h.tile, s = h.inst.scale, px = h.t / cam.K, texel = A.texel * s, tex = this.tex;
    const r = { name: A.name, level: A.level[t], maxLevel: A.maxLevel, leaf: !A.childCount[t], dist: h.t, pixel: px, texel, needMip: 0, haveMip: -1,
      edge: Math.sqrt(2 * (A.hi[t * 3] - A.lo[t * 3]) * (A.hi[t * 3 + 2] - A.lo[t * 3 + 2]) / Math.max(1, A.tcount[t])) * s };
    const c = tex && !tex.disabled ? tex.centre : null;
    if (c && c.asset === A.index) { r.needMip = c.mip; r.haveMip = tex.shownMip(A, c.mip, c.x, c.y); r.mag = c.mag; r.fb = true; }
    return r;
  }
  // Drop every loaded tile (to watch the stream again).
  reset() {
    this.gen++; this.inflating = 0; this.ready.length = 0;
    for (const A of this.scene.assets) {
      for (let t = 0; t < A.n; t++) { if (A.vbuf[t]) { A.vbuf[t].destroy(); A.ibuf[t].destroy(); A.vbuf[t] = A.ibuf[t] = undefined; } A.raw[t] = undefined; if (!this.scene.listsShipped) A.plist[t] = undefined; }
      A.state.fill(0); A.wantFrame.fill(-1); A.loaded = 0; A.gpuBytes = 0;
    }
    for (const inst of this.scene.instances) { inst.g.fill(0); inst.gf.fill(-9); }
    if (this.tex) this.tex.reset();
    Object.assign(this.stats, { tilesLoaded: 0, gpuBytes: 0, payloadBytes: 0, decodeMs: 0, decodeCount: 0, inflateMs: 0 });
  }
}

// ---------------------------------------------------------------- renderer
const LOD_COLORS = [[0.86, 0.25, 0.22], [0.93, 0.55, 0.16], [0.90, 0.80, 0.22], [0.42, 0.74, 0.30], [0.20, 0.68, 0.66], [0.26, 0.48, 0.86], [0.60, 0.38, 0.84]];
export const LOD_COLORS_CSS = LOD_COLORS.map((c) => 'rgb(' + c.map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255)).join(',') + ')');
export const MIP_BIAS_DEFAULT = 0;
export const WGSL = /* wgsl */`
struct Frame {
  viewProj : mat4x4f,
  eye : vec4f,      // xyz camera, w ground height
  right : vec4f,    // camera right * tan(half fov x)
  up : vec4f,       // camera up * tan(half fov y)
  fwd : vec4f,
  sun : vec4f,      // xyz direction to the sun, w fog density
  opts : vec4f,     // x: 1 = colour by LOD level, y: texture 0 off / 1 colour / 2 colour and normal map, z: 1 = show texture mip
  atlas : vec4f,    // 1 / size of the colour atlas (xy) and of the normal atlas (zw), in texels
};
struct Draw {
  model : mat4x4f,
  qmin : vec4f,     // xyz lattice origin, w kind (0 rock, 1 ground)
  qstep : vec4f,    // xyz lattice step, w scan index
  tint : vec4f,
};
@group(0) @binding(0) var<uniform> F : Frame;
@group(0) @binding(1) var samp : sampler;
@group(0) @binding(2) var colorAtlas : texture_2d<f32>;
@group(0) @binding(3) var normalAtlas : texture_2d<f32>;
@group(0) @binding(4) var sampRep : sampler;
@group(0) @binding(5) var grainTex : texture_2d_array<f32>;
@group(0) @binding(6) var slotPole : texture_2d<u32>;
@group(1) @binding(0) var<uniform> D : Draw;
@group(2) @binding(0) var pageTable : texture_2d<u32>;
struct FOut {
  @location(0) color : vec4f,
  @location(1) want : vec4u,    // which texture page and mip this pixel asked for (read back at 1/8 size); see Textures.feedback
};

const SKY_TOP = vec3f(0.20, 0.42, 0.74);
const SKY_HORIZON = vec3f(0.66, 0.78, 0.88);
const SUN_COL = vec3f(1.0, 0.94, 0.84);
const TEX_SIZE = __SIZE__.0;      // texels across the scan's atlas at mip 0
const GRID0 = __GRID__;           // pages across at mip 0
const TOP_MIP = __TOP__;
const MIP_BIAS = __BIAS__;   // 0.5 picks the mip half a step finer than plain trilinear would
const PAGE = __PAGE__.0;
const GRAIN = __GRAIN__.0;   // texels across a grain tile
const GUT = __GUT__.0;
const CSLOT = vec2f(__CW__.0, __CH__.0);   // one colour slot in the atlas

const LODC = array<vec3f, 7>(${LOD_COLORS.map((c) => 'vec3f(' + c.join(', ') + ')').join(', ')});

fn skyColor(dir : vec3f) -> vec3f {
  let h = clamp(dir.y, 0.0, 1.0);
  var c = mix(SKY_HORIZON, SKY_TOP, pow(h, 0.55));
  let s = max(dot(dir, F.sun.xyz), 0.0);
  c += SUN_COL * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.12);
  return c;
}
fn encode(c : vec3f) -> vec4f {
  let m = c / (vec3f(1.0) + c * 0.25);
  return vec4f(pow(m, vec3f(1.0 / 2.2)), 1.0);
}
fn octDecode(q : u32) -> vec3f {
  let e = vec2f(f32(q & 255u), f32(q >> 8u)) / 255.0 * 2.0 - 1.0;
  let z = 1.0 - abs(e.x) - abs(e.y);
  let t = max(-z, 0.0);
  let xy = e - select(vec2f(-t), vec2f(t), e >= vec2f(0.0));
  return normalize(vec3f(xy, z));
}

struct VOut {
  @builtin(position) pos : vec4f,
  @location(0) world : vec3f,
  @location(1) normal : vec3f,
  @location(2) uv : vec2f,
  @location(3) rec : vec4f,     // morph, level, spare, spare
};
// q: lattice position and packed normal. uv: texture coordinate. dz.x: distance along the normal to the parent tile's surface.
// rec (one per draw): morph 0..1, scale of dz, LOD level.
@vertex fn vsMesh(@location(0) q : vec4u, @location(1) uv : vec2f, @location(2) dz : vec2i, @location(3) rec : vec4f) -> VOut {
  var o : VOut;
  let n = octDecode(q.w);
  // geomorph: at morph 0 the vertex lies on the surface of the coarser tile it replaces, at 1 in its own place
  let local = D.qmin.xyz + vec3f(q.xyz) * D.qstep.xyz + n * (f32(dz.x) * rec.y * (1.0 - rec.x));
  let world = D.model * vec4f(local, 1.0);
  o.world = world.xyz;
  o.normal = (D.model * vec4f(n, 0.0)).xyz;
  o.uv = uv;
  o.rec = vec4f(rec.x, rec.z, 0.0, 0.0);
  o.pos = F.viewProj * world;
  return o;
}
fn gridLine(p : vec2f, cell : f32) -> f32 {
  let g = p / cell;
  let w = fwidth(g);
  let a = abs(fract(g - 0.5) - 0.5) / max(w, vec2f(1e-5));
  let fade = clamp(1.0 - max(w.x, w.y) * 1.5, 0.0, 1.0);
  return (1.0 - clamp(min(a.x, a.y), 0.0, 1.0)) * fade;
}
// Page table: which atlas slot holds the best loaded page for this place at this mip. xy slot, z mip of that page, w 255 when there is one.
fn pageEntry(uv : vec2f, mip : i32) -> vec4u {
  let w = GRID0 >> u32(mip);
  let c = clamp(vec2i(uv * f32(w)), vec2i(0), vec2i(i32(w) - 1));
  return textureLoad(pageTable, c, mip);
}
fn pageLocal(uv : vec2f, e : vec4u) -> vec2f {   // 0..1 inside the page the entry points to
  let w = f32(GRID0 >> e.z);
  let c = clamp(floor(uv * w), vec2f(0.0), vec2f(w - 1.0));
  return uv * w - c;
}
fn pageColor(uv : vec2f, e : vec4u) -> vec3f {
  let p = pageLocal(uv, e) * PAGE;
  return textureSampleLevel(colorAtlas, samp, (vec2f(e.xy) * CSLOT + vec2f(GUT) + p) * F.atlas.xy, 0.0).rgb;
}
// Object-space normal of the full-resolution scan (baked from the source's 8K normal map), so the shading is the same
// whichever LOD level of the mesh carries it: a coarser tile no longer changes the light, only the silhouette.
fn pageNormal(uv : vec2f, e : vec4u) -> vec3f {
  let p = ((vec2f(e.xy) * CSLOT + vec2f(GUT) + pageLocal(uv, e) * PAGE) * F.atlas.zw);
  // two octahedral coordinates around the pole this slot's page was stored with (enc.js)
  let f = textureSampleLevel(normalAtlas, samp, p, 0.0).rg * 2.0 - 1.0;
  var t = vec3f(f, 1.0 - abs(f.x) - abs(f.y));
  let k = max(-t.z, 0.0);
  t.x += select(k, -k, t.x >= 0.0); t.y += select(k, -k, t.y >= 0.0);
  t = normalize(t);
  switch textureLoad(slotPole, e.xy, 0).r {
    case 0u { return vec3f(t.z, t.x, t.y); } case 1u { return vec3f(-t.z, t.x, t.y); }
    case 2u { return vec3f(t.y, t.z, t.x); } case 3u { return vec3f(t.y, -t.z, t.x); }
    case 5u { return vec3f(t.x, t.y, -t.z); } default { return t; } }
}
@fragment fn fsMesh(v : VOut) -> FOut {
  // every screen derivative is taken here, before any branch
  let dp1 = dpdx(v.world);
  let dp2 = dpdy(v.world);
  let uvt = v.uv * TEX_SIZE;
  let du1 = dpdx(uvt);
  let du2 = dpdy(uvt);
  let l1 = gridLine(v.world.xz, 1.0);
  let l10 = gridLine(v.world.xz, 10.0);

  let toEye = F.eye.xyz - v.world;
  let dist = length(toEye);
  let V = toEye / max(dist, 1e-5);
  var n = vec3f(0.0, 1.0, 0.0);
  var albedo = D.tint.rgb;
  var want = vec4u(0u, 0u, 15u, 0u);   // nothing wanted
  if (D.qmin.w < 0.5) {
    // the face normal only decides which side we look at; shading uses the scan's own vertex normal, the same at every LOD level
    var fn_ = normalize(cross(dp1, dp2));
    if (dot(fn_, V) < 0.0) { fn_ = -fn_; }
    n = normalize(v.normal);
    if (dot(n, fn_) < 0.0) { n = -n; }
    let up = clamp(n.y, 0.0, 1.0);
    var shown = 5.0;
    if (F.opts.y > 0.5) {
      let rho = log2(max(max(length(du1), length(du2)), 1e-8));   // texels per pixel, as a power of two
      let rawLod = rho - MIP_BIAS;
      let lod = clamp(rawLod, 0.0, f32(TOP_MIP));
      let m0 = i32(floor(lod));
      let f = lod - f32(m0);
      // the next coarser mip is blended in only over the outer half of each mip's range, so only that half asks for its page
      let fb = clamp(f * 2.0 - 1.0, 0.0, 1.0);
      let cell = min(vec2u(v.uv * f32(GRID0 >> u32(m0))), vec2u((GRID0 >> u32(m0)) - 1u));
      want = vec4u(cell.x, cell.y, u32(m0) | (u32(D.qstep.w) << 4u), select(0u, 128u, fb > 0.0 && m0 < i32(TOP_MIP)) | select(0u, 64u, rho < 0.0));
      let e0 = pageEntry(v.uv, m0);
      let e1 = pageEntry(v.uv, min(m0 + 1, i32(TOP_MIP)));
      if (e0.w > 0u && e1.w > 0u) {
        albedo = pageColor(v.uv, e0);
        if (fb > 0.0) { albedo = mix(albedo, pageColor(v.uv, e1), fb); }
        shown = mix(f32(e0.z), f32(e1.z), fb);
        if (F.opts.y > 1.5) {
          // object-space normal, blended between the two mips like the colour, then turned with the instance
          var no = pageNormal(v.uv, e0);
          if (fb > 0.0) { no = mix(no, pageNormal(v.uv, e1), fb); }
          n = normalize((D.model * vec4f(no, 0.0)).xyz);
        }
        // past the source: where a texel covers more than a pixel, add the scan's own finest octave one octave finer
        // (two octaves at 4x), fading in with the magnification. Brightness only; costs one or two samples of a 16 KB tile.
        let magn = clamp(-rho, 0.0, 2.0);
        if (magn > 0.0 && F.opts.w > 0.5) {
          let dc = uvt * (2.0 / GRAIN);
          let g1 = textureSampleLevel(grainTex, sampRep, dc, i32(D.qstep.w), 0.0).r * 2.0 - 1.0;
          let g2 = textureSampleLevel(grainTex, sampRep, dc * 2.03 + vec2f(0.37, 0.71), i32(D.qstep.w), 0.0).r * 2.0 - 1.0;
          let g = (g1 * clamp(magn, 0.0, 1.0) + 0.7 * g2 * clamp(magn - 1.0, 0.0, 1.0)) * 0.5;
          albedo = albedo * (1.0 + g);
        }
      } else {
        albedo = mix(albedo * 0.66, albedo * 1.08, up);
      }
    } else {
      albedo = mix(albedo * 0.66, albedo * 1.08, up);
    }
    if (F.opts.x > 0.5) { albedo = LODC[min(u32(v.rec.y + 0.5), 6u)] * mix(0.55, 0.8, up) * mix(0.6, 1.0, v.rec.x); }
    if (F.opts.z > 0.5) { albedo = mix(LODC[min(u32(shown), 6u)], LODC[min(u32(shown) + 1u, 6u)], fract(shown)) * 0.7; }
  } else {
    albedo = mix(albedo, albedo * 0.86, l1 * 0.5);
    albedo = mix(albedo, albedo * 0.66, l10);
  }
  let ndl = max(dot(n, F.sun.xyz), 0.0);
  let hemi = mix(vec3f(0.20, 0.17, 0.14), vec3f(0.36, 0.44, 0.56), n.y * 0.5 + 0.5);
  var c = albedo * (SUN_COL * ndl * 1.9 + hemi * 0.6);
  let fog = 1.0 - exp(-dist * F.sun.w);
  c = mix(c, skyColor(normalize(vec3f(-V.x, 0.03, -V.z))), fog);
  return FOut(encode(c), want);
}

struct SkyOut {
  @builtin(position) pos : vec4f,
  @location(0) ndc : vec2f,
};
@vertex fn vsSky(@builtin(vertex_index) i : u32) -> SkyOut {
  var o : SkyOut;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  o.pos = vec4f(p, 0.0, 1.0);
  o.ndc = p;
  return o;
}
@fragment fn fsSky(v : SkyOut) -> @location(0) vec4f {
  let dir = normalize(F.fwd.xyz + v.ndc.x * F.right.xyz + v.ndc.y * F.up.xyz);
  var c = skyColor(dir);
  if (dir.y < 0.0) { c = mix(SKY_HORIZON, vec3f(0.55, 0.60, 0.62), clamp(-dir.y * 4.0, 0.0, 1.0)); }
  return encode(c);
}`;
// Second, tiny pass: keep one pixel in 8x8 of the page requests (a different one each frame) so the read-back stays small.
export const WGSL_FB = /* wgsl */`
@group(0) @binding(0) var src : texture_2d<u32>;
@group(0) @binding(1) var<uniform> J : vec4u;   // xy offset inside the 8x8 block, z block size
@vertex fn vs(@builtin(vertex_index) i : u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p : vec4f) -> @location(0) vec4u {
  let size = vec2i(textureDimensions(src));
  return textureLoad(src, min(vec2i(p.xy) * i32(J.z) + vec2i(J.xy), size - vec2i(1)), 0);
}`;
const FB_JX = [0, 4, 2, 6, 1, 5, 3, 7, 0, 4, 2, 6, 1, 5, 3, 7], FB_JY = [0, 4, 6, 2, 3, 7, 5, 1, 4, 0, 2, 6, 7, 3, 1, 5];

const SLOT = 256;
export class Renderer {
  // tex: the Textures object, or null to draw without textures
  constructor({ device, format, scene, tex, onError }) {
    this.device = device; this.format = format; this.scene = scene; this.tex = tex || null; this.onError = onError || (() => {});
    this.depth = null; this.depthW = 0; this.depthH = 0; this.gpuMs = null; this.tsBusy = false; this.ts = null; this.recBuf = null; this.recCap = 0;
    this.fb = null; this.fbBusy = false; this.fbCount = 0; this.fbBytes = 0;
  }
  async init() {
    const d = this.device, scene = this.scene, T = scene.tex, tex = this.tex;
    const code = WGSL.replace('__BIAS__', (this.mipBias != null ? this.mipBias : MIP_BIAS_DEFAULT).toFixed(2)).replace('__SIZE__', T.size).replace('__GRID__', (T.size / T.page) + 'u').replace('__TOP__', (T.mips - 1) + 'u').replace('__PAGE__', T.page).replace('__GUT__', T.gutter)
      .replace('__CW__', T.w).replace('__CH__', T.page + 2 * T.gutter).replace('__GRAIN__', (scene.assets[0].detail && scene.assets[0].detail.size) || 128);
    const module = d.createShaderModule({ code });
    if (module.getCompilationInfo) {
      const info = await module.getCompilationInfo();
      const errs = info.messages.filter((m) => m.type === 'error');
      if (errs.length) throw new Error('셰이더 오류: ' + errs.map((m) => m.lineNum + ':' + m.linePos + ' ' + m.message).join(' / '));
    }
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, FR = GPUShaderStage.FRAGMENT;
    const bgl0 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: { type: 'uniform' } }, { binding: 1, visibility: FR, sampler: { type: 'filtering' } },
      { binding: 2, visibility: FR, texture: { sampleType: 'float' } }, { binding: 3, visibility: FR, texture: { sampleType: 'float' } },
      { binding: 4, visibility: FR, sampler: { type: 'filtering' } }, { binding: 5, visibility: FR, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      { binding: 6, visibility: FR, texture: { sampleType: 'uint' } }] });
    const bgl1 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 112 } }] });
    const bgl2 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, texture: { sampleType: 'uint' } }] });
    const layout = d.createPipelineLayout({ bindGroupLayouts: [bgl0, bgl1, bgl2] });
    const depthStencil = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' };
    this.meshPipe = await d.createRenderPipelineAsync({ layout,
      vertex: { module, entryPoint: 'vsMesh', buffers: [
        { arrayStride: VSTRIDE, attributes: [{ shaderLocation: 0, offset: 0, format: 'uint16x4' }, { shaderLocation: 1, offset: 8, format: 'unorm16x2' }, { shaderLocation: 2, offset: 12, format: 'sint16x2' }] },
        { arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 3, offset: 0, format: 'float32x4' }] }] },
      fragment: { module, entryPoint: 'fsMesh', targets: [{ format: this.format }, { format: 'rgba8uint' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil });
    this.skyPipe = await d.createRenderPipelineAsync({ layout,
      vertex: { module, entryPoint: 'vsSky' }, fragment: { module, entryPoint: 'fsSky', targets: [{ format: this.format }, { format: 'rgba8uint', writeMask: 0 }] },
      primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' } });
    this.frameBuf = d.createBuffer({ size: 176, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.frameData = new Float32Array(44);
    const nslots = scene.instances.length + 1;
    this.groundSlot = nslots - 1;
    this.drawBuf = d.createBuffer({ size: nslots * SLOT, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const data = new Float32Array(nslots * SLOT / 4);
    let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (const inst of scene.instances) {
      const A = inst.asset, v = 0.85 + rnd() * 0.3, warm = rnd() * 0.06;
      const base = A.index === 0 ? [0.33, 0.30, 0.26] : [(0.35 + warm) * v, 0.30 * v, (0.25 - warm) * v];
      const o = inst.index * SLOT / 4;
      data.set(inst.model, o); data.set([A.min[0], A.min[1], A.min[2], 0], o + 16); data.set([A.step[0], A.step[1], A.step[2], A.index], o + 20); data.set([base[0], base[1], base[2], 1], o + 24);
    }
    const G = 600, go = this.groundSlot * SLOT / 4;
    data.set(modelMat([0, 0, 0], 0, 1), go); data.set([-G, scene.ground, -G, 1], go + 16); data.set([2 * G / 65535, 0, 2 * G / 65535, 0], go + 20); data.set([0.60, 0.49, 0.33, 1], go + 24);
    d.queue.writeBuffer(this.drawBuf, 0, data);
    // without textures: 1x1 stand-ins, and the shader is told not to sample
    const stand = (format, usage) => d.createTexture({ size: [1, 1], format, usage: usage || GPUTextureUsage.TEXTURE_BINDING });
    const color = tex ? tex.color : stand('rgba8unorm-srgb'), normal = tex ? tex.normal : stand('rg8unorm'), poles = tex ? tex.poles : stand('r32uint');
    this.atlasInv = [1 / color.width, 1 / color.height, 1 / normal.width, 1 / normal.height];
    this.sampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    // grain tiles (one per scan, a layer each), repeated across the surface
    this.samplerRep = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    { const DS = (scene.assets[0].detail && scene.assets[0].detail.size) || 1, L = Math.max(2, scene.assets.length);
      this.detail = d.createTexture({ size: [DS, DS, L], format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      scene.assets.forEach((A, i) => { if (A.detail) d.queue.writeTexture({ texture: this.detail, origin: [0, 0, i] }, A.detail, { bytesPerRow: DS }, [DS, DS, 1]); }); }
    this.bg0 = d.createBindGroup({ layout: bgl0, entries: [{ binding: 0, resource: { buffer: this.frameBuf } }, { binding: 1, resource: this.sampler },
      { binding: 2, resource: color.createView() }, { binding: 3, resource: normal.createView() },
      { binding: 4, resource: this.samplerRep }, { binding: 5, resource: this.detail.createView({ dimension: '2d-array' }) },
      { binding: 6, resource: poles.createView() }] });
    this.bg1 = d.createBindGroup({ layout: bgl1, entries: [{ binding: 0, resource: { buffer: this.drawBuf, offset: 0, size: 112 } }] });
    this.bg2 = scene.assets.map((A) => d.createBindGroup({ layout: bgl2, entries: [{ binding: 0, resource: (tex ? A.table : stand('rgba8uint')).createView() }] }));
    this.groundV = d.createBuffer({ size: 64, usage: GPUBufferUsage.VERTEX, mappedAtCreation: true });
    const gv = new Uint16Array(this.groundV.getMappedRange()), up = 127 | (255 << 8);   // normal straight up
    [[0, 0], [65535, 0], [0, 65535], [65535, 65535]].forEach((p, i) => gv.set([p[0], 0, p[1], up, 0, 0, 0, 0], i * 8)); this.groundV.unmap();
    this.groundI = d.createBuffer({ size: 12, usage: GPUBufferUsage.INDEX, mappedAtCreation: true });
    new Uint16Array(this.groundI.getMappedRange()).set([0, 2, 1, 1, 2, 3]); this.groundI.unmap();
    const fbModule = d.createShaderModule({ code: WGSL_FB });
    this.fbLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, texture: { sampleType: 'uint' } }, { binding: 1, visibility: FR, buffer: { type: 'uniform' } }] });
    this.fbPipe = await d.createRenderPipelineAsync({ layout: d.createPipelineLayout({ bindGroupLayouts: [this.fbLayout] }),
      vertex: { module: fbModule, entryPoint: 'vs' }, fragment: { module: fbModule, entryPoint: 'fs', targets: [{ format: 'rgba8uint' }] }, primitive: { topology: 'triangle-list' } });
    this.fbUniform = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    if (d.features.has('timestamp-query')) {
      try {
        this.ts = { set: d.createQuerySet({ type: 'timestamp', count: 2 }),
          resolve: d.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
          read: d.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) };
      } catch (e) { this.ts = null; }
    }
  }
  _depthView(w, h) {
    if (!this.depth || this.depthW !== w || this.depthH !== h) {
      if (this.depth) this.depth.destroy();
      this.depth = this.device.createTexture({ size: [w, h], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT });
      this.depthView = this.depth.createView(); this.depthW = w; this.depthH = h;
    }
    return this.depthView;
  }
  // Targets for the page requests: full size next to the colour target, and the 1/8 size copy that is read back.
  _fbTargets(w, h) {
    let f = this.fb;
    if (!f || f.w !== w || f.h !== h) {
      if (f) { f.full.destroy(); f.small.destroy(); if (!f.busy) f.read.destroy(); else f.dead = true; }
      const d = this.device, sw = Math.ceil(w / FB_SCALE), sh = Math.ceil(h / FB_SCALE), bpr = (sw * 4 + 255) & ~255;
      f = this.fb = { w, h, sw, sh, bpr, busy: false, dead: false,
        full: d.createTexture({ size: [w, h], format: 'rgba8uint', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }),
        small: d.createTexture({ size: [sw, sh], format: 'rgba8uint', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }),
        read: d.createBuffer({ size: bpr * sh, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) };
      f.fullView = f.full.createView(); f.smallView = f.small.createView();
      f.bind = d.createBindGroup({ layout: this.fbLayout, entries: [{ binding: 0, resource: f.fullView }, { binding: 1, resource: { buffer: this.fbUniform } }] });
      this.fbBytes = w * h * 4 + sw * sh * 4 + bpr * sh;
    }
    return f;
  }
  // colorView: the canvas (or test) texture view for this frame. world: what World.update chose. Everything is encoded and submitted here, once.
  // opts: lodColor, texMode (0 off, 1 colour, 2 colour and normal map), mipColor
  render(colorView, cam, world, opts) {
    const d = this.device, f = this.frameData, sun = norm([0.45, 0.62, 0.35]);
    const texMode = this.tex && !this.tex.disabled ? (opts.texMode === undefined ? 2 : opts.texMode) : 0;
    f.set(cam.viewProj, 0); f.set([cam.eye[0], cam.eye[1], cam.eye[2], this.scene.ground], 16);
    f.set([cam.right[0] * cam.tanX, cam.right[1] * cam.tanX, cam.right[2] * cam.tanX, 0], 20);
    f.set([cam.up[0] * cam.tanY, cam.up[1] * cam.tanY, cam.up[2] * cam.tanY, 0], 24);
    f.set([cam.fwd[0], cam.fwd[1], cam.fwd[2], 0], 28); f.set([sun[0], sun[1], sun[2], 0.0016], 32); f.set([opts.lodColor ? 1 : 0, texMode, opts.mipColor ? 1 : 0, opts.grain === false ? 0 : 1], 36); f.set(this.atlasInv, 40);
    d.queue.writeBuffer(this.frameBuf, 0, f);
    // one small record per draw (morph, morph scale, level), read as per-instance vertex data
    const nrec = world.drawCount;
    if (nrec > this.recCap) { if (this.recBuf) this.recBuf.destroy(); this.recCap = Math.max(1024, nrec * 2); this.recBuf = d.createBuffer({ size: this.recCap * 16, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); }
    d.queue.writeBuffer(this.recBuf, 0, world.drawData, 0, nrec * 4);
    const useTs = !!this.ts && !this.tsBusy;
    const fb = this._fbTargets(cam.width, cam.height), readFb = texMode > 0 && !fb.busy;
    const enc = d.createCommandEncoder();
    const desc = { colorAttachments: [{ view: colorView, clearValue: { r: 0.66, g: 0.78, b: 0.88, a: 1 }, loadOp: 'clear', storeOp: 'store' },
      { view: fb.fullView, clearValue: { r: 0, g: 0, b: 15, a: 0 }, loadOp: 'clear', storeOp: readFb ? 'store' : 'discard' }],
      depthStencilAttachment: { view: this._depthView(cam.width, cam.height), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } };
    if (useTs) desc.timestampWrites = { querySet: this.ts.set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
    const pass = enc.beginRenderPass(desc);
    pass.setBindGroup(0, this.bg0);
    pass.setBindGroup(1, this.bg1, [this.groundSlot * SLOT]);
    pass.setBindGroup(2, this.bg2[0]);
    pass.setPipeline(this.skyPipe); pass.draw(3);
    pass.setPipeline(this.meshPipe);
    pass.setVertexBuffer(1, this.recBuf);
    pass.setVertexBuffer(0, this.groundV); pass.setIndexBuffer(this.groundI, 'uint16'); pass.drawIndexed(6, 1, 0, 0, 0);
    for (const inst of this.scene.instances) {
      const n = inst.draws.length; if (!n) continue;
      const A = inst.asset;
      pass.setBindGroup(1, this.bg1, [inst.index * SLOT]); pass.setBindGroup(2, this.bg2[A.index]);
      for (let i = 0; i < n; i++) {
        const t = inst.draws[i];
        pass.setVertexBuffer(0, A.vbuf[t]); pass.setIndexBuffer(A.ibuf[t], 'uint16'); pass.drawIndexed(A.tcount[t] * 3, 1, 0, 0, inst.drawStart + i);
      }
    }
    pass.end();
    if (readFb) {
      const k = this.fbCount++ & 15;
      d.queue.writeBuffer(this.fbUniform, 0, new Uint32Array([FB_JX[k], FB_JY[k], FB_SCALE, 0]));
      const p2 = enc.beginRenderPass({ colorAttachments: [{ view: fb.smallView, clearValue: { r: 0, g: 0, b: 15, a: 0 }, loadOp: 'clear', storeOp: 'store' }] });
      p2.setPipeline(this.fbPipe); p2.setBindGroup(0, fb.bind); p2.draw(3); p2.end();
      enc.copyTextureToBuffer({ texture: fb.small }, { buffer: fb.read, bytesPerRow: fb.bpr }, [fb.sw, fb.sh]);
    }
    if (useTs) { enc.resolveQuerySet(this.ts.set, 0, 2, this.ts.resolve, 0); enc.copyBufferToBuffer(this.ts.resolve, 0, this.ts.read, 0, 16); }
    d.queue.submit([enc.finish()]);
    if (readFb) {
      fb.busy = true; const tex = this.tex, gen = tex.gen;
      fb.read.mapAsync(GPUMapMode.READ).then(() => {
        if (!fb.dead && gen === tex.gen) tex.feedback(new Uint8Array(fb.read.getMappedRange()), fb.sw, fb.sh, fb.bpr);
        fb.read.unmap(); fb.busy = false; if (fb.dead) fb.read.destroy(); else if (this.onFeedback) this.onFeedback();
      }).catch(() => { fb.busy = false; });
    }
    if (useTs) {
      this.tsBusy = true; const ts = this.ts;
      ts.read.mapAsync(GPUMapMode.READ).then(() => {
        const a = new BigInt64Array(ts.read.getMappedRange()), ns = Number(a[1] - a[0]); ts.read.unmap();
        if (ns >= 0 && ns < 1e9) { this.gpuMs = ns / 1e6; if (this.onGpuMs) this.onGpuMs(); } this.tsBusy = false;
      }).catch(() => { this.ts = null; this.tsBusy = false; });
    }
  }
}
