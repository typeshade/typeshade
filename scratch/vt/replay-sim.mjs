// Offline replay simulator (DESIGN 6.2, 6.5, 7.3). No GPU and no network.
// usage: node replay-sim.mjs --traces "out/traces/path-v*.json" --archive out/sand-4k.tsvt2 [--json out/results/replay.json]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const archivePath = opt('archive', 'out/sand-4k.tsvt2');
const tracePattern = opt('traces', 'out/traces/path-v*.json');
const jsonOut = opt('json', '');

const head = readFileSync(archivePath).subarray(0, 4096);
const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
const levelCount = hv.getUint32(8 + 5 * 4, true);
const tileBytes = hv.getUint32(8 + 6 * 4, true);
const planeSize = 8;
const levels = [];
for (let i = 0; i < levelCount; i++) {
  const o = 64 + i * 32;
  levels.push({ tx: hv.getUint32(o + 8, true), ty: hv.getUint32(o + 12, true), first: hv.getUint32(o + 16, true), base: hv.getUint32(o + 20, true) });
}
const morton = (x, y) => {
  let d = 0;
  for (let i = 0; i < 16; i++) d += (((x >> i) & 1) << (2 * i)) + (((y >> i) & 1) << (2 * i + 1));
  return d;
};
const levelOf = (key) => {
  let l = levelCount - 1;
  while (l > 0 && levels[l].first > key) l--;
  return l;
};
const info = (key) => {
  const l = levelOf(key);
  const lv = levels[l];
  const local = key - lv.first;
  return { level: l, tx: local % lv.tx, ty: Math.floor(local / lv.tx) };
};
const parentOf = (key) => {
  const { level, tx, ty } = info(key);
  if (level + 1 >= levelCount) return -1;
  return levels[level + 1].first + (ty >> 1) * levels[level + 1].tx + (tx >> 1);
};
const mortonOffset = (key) => {
  const { level, tx, ty } = info(key);
  return levels[level].base + morton(tx, ty) * tileBytes;
};
const firstBlockBytes = 262144;
const pinned = new Set();
for (let key = 0; key < levels[levelCount - 1].first + 1; key++) if (mortonOffset(key) + tileBytes <= firstBlockBytes) pinned.add(key);
const tileCenter = (key) => {
  const { level, tx, ty } = info(key);
  const side = levels[level].tx;
  return [((tx + 0.5) / side - 0.5) * planeSize, ((ty + 0.5) / side - 0.5) * planeSize];
};

const files = readdirSync(dirname(tracePattern)).filter((f) => new RegExp(`^${basename(tracePattern).replace('*', '.*')}$`).test(f)).sort();
const traces = files.map((f) => JSON.parse(readFileSync(join(dirname(tracePattern), f), 'utf8')));
const framesOf = (trace) =>
  trace.map((f, i) => {
    const all = new Map();
    for (const k of f.keys) for (let q = k; q >= 0 && !all.has(q); q = parentOf(q)) all.set(q, true);
    const ordered = [...all.keys()].filter((k) => !pinned.has(k)).sort((a, b) => levelOf(b) - levelOf(a) || a - b);
    const prev = trace[Math.max(0, i - 5)].pos;
    const vel = f.pos.map((v, j) => (v - prev[j]) / 5);
    return { t: f.t, listed: new Set(f.keys.filter((k) => !pinned.has(k))), ordered, cam: f.pos.map((v, j) => v + vel[j] * 10) };
  });
const prepared = traces.map(framesOf);

class Lru {
  constructor() {
    this.m = new Map();
  }
  has(k) {
    return this.m.has(k);
  }
  touch(k) {
    this.m.delete(k);
    this.m.set(k, 1);
  }
  add(k) {
    this.m.set(k, 1);
  }
  remove(k) {
    this.m.delete(k);
  }
  get size() {
    return this.m.size;
  }
  *order() {
    yield* this.m.keys();
  }
}

class LruPolicy {
  constructor(cap) {
    this.l = new Lru();
  }
  has(k) {
    return this.l.has(k);
  }
  hit(k) {
    this.l.touch(k);
  }
  insert(k, ctx) {
    const evicted = [];
    while (this.l.size >= ctx.cap) {
      const v = ctx.pick(this.l.order());
      if (v === undefined) return { admitted: false, evicted };
      this.l.remove(v);
      evicted.push(v);
    }
    this.l.add(k);
    return { admitted: true, evicted };
  }
}

class SlruPolicy {
  constructor(cap) {
    this.prob = new Lru();
    this.prot = new Lru();
    this.protCap = Math.max(1, Math.floor(cap * 0.8));
  }
  has(k) {
    return this.prob.has(k) || this.prot.has(k);
  }
  hit(k) {
    if (this.prot.has(k)) return this.prot.touch(k);
    this.prob.remove(k);
    this.prot.add(k);
    if (this.prot.size > this.protCap) {
      const d = this.prot.order().next().value;
      this.prot.remove(d);
      this.prob.add(d);
    }
  }
  insert(k, ctx) {
    const evicted = [];
    while (this.prob.size + this.prot.size >= ctx.cap) {
      const v = ctx.pick(this.prob.size ? this.prob.order() : this.prot.order());
      if (v === undefined) return { admitted: false, evicted };
      this.prob.remove(v);
      this.prot.remove(v);
      evicted.push(v);
    }
    this.prob.add(k);
    return { admitted: true, evicted };
  }
}

class TinyLfuPolicy {
  constructor(cap) {
    this.window = new Lru();
    this.windowCap = Math.max(1, Math.floor(cap * 0.01));
    this.main = new SlruPolicy(cap - this.windowCap);
    this.sketch = Array.from({ length: 4 }, () => new Uint8Array(4096));
    this.seen = 0;
    this.resetAt = cap * 10;
  }
  slot(row, k) {
    return (Math.imul(k + 1, 0x9e3779b1 + row * 0x85ebca6b) >>> 20) & 4095;
  }
  freq(k) {
    return Math.min(...this.sketch.map((r, i) => r[this.slot(i, k)]));
  }
  record(k) {
    this.sketch.forEach((r, i) => {
      const s = this.slot(i, k);
      if (r[s] < 15) r[s]++;
    });
    if (++this.seen >= this.resetAt) {
      this.seen = 0;
      for (const r of this.sketch) for (let i = 0; i < r.length; i++) r[i] >>= 1;
    }
  }
  has(k) {
    return this.window.has(k) || this.main.has(k);
  }
  hit(k) {
    this.record(k);
    if (this.window.has(k)) this.window.touch(k);
    else this.main.hit(k);
  }
  insert(k, ctx) {
    this.record(k);
    const evicted = [];
    this.window.add(k);
    while (this.window.size > this.windowCap) {
      const cand = this.window.order().next().value;
      this.window.remove(cand);
      if (this.main.prob.size + this.main.prot.size < ctx.cap - this.windowCap) {
        this.main.prob.add(cand);
        continue;
      }
      const victim = ctx.pick(this.main.prob.size ? this.main.prob.order() : this.main.prot.order());
      if (victim !== undefined && this.freq(cand) > this.freq(victim)) {
        this.main.prob.remove(victim);
        this.main.prot.remove(victim);
        evicted.push(victim);
        this.main.prob.add(cand);
      } else evicted.push(cand);
    }
    return { admitted: !evicted.includes(k), evicted };
  }
}

class SpatialPolicy {
  constructor(cap, lambda) {
    this.used = new Map();
    this.lambda = lambda;
  }
  has(k) {
    return this.used.has(k);
  }
  hit(k, ctx) {
    this.used.set(k, ctx.frame);
  }
  insert(k, ctx) {
    const evicted = [];
    while (this.used.size >= ctx.cap) {
      let best;
      let bestScore = -Infinity;
      for (const [key, last] of this.used) {
        if (!ctx.canEvict(key)) continue;
        const [cx, cz] = tileCenter(key);
        const dist = Math.hypot(cx - ctx.cam[0], ctx.cam[1], cz - ctx.cam[2]);
        const score = ctx.frame - last + this.lambda * dist;
        if (score > bestScore) {
          bestScore = score;
          best = key;
        }
      }
      if (best === undefined) return { admitted: false, evicted };
      this.used.delete(best);
      evicted.push(best);
    }
    this.used.set(k, ctx.frame);
    return { admitted: true, evicted };
  }
}

function simulate(makePolicy, frames, cap, { hier }) {
  const policy = makePolicy(cap);
  const children = new Map();
  const resident = new Set();
  const everFetched = new Set();
  const stats = { listed: 0, listedHits: 0, missFrames: 0, fetched: 0, refetched: 0, frames: frames.length };
  const fetches = [];
  frames.forEach((f, fi) => {
    let missed = false;
    const ctx = {
      cap,
      frame: fi,
      cam: f.cam,
      canEvict: (key) => !hier || !children.get(key),
      pick(iter) {
        for (const key of iter) if (!hier || !children.get(key)) return key;
        return undefined;
      },
    };
    for (const key of f.ordered) {
      const isListed = f.listed.has(key);
      if (isListed) stats.listed++;
      if (policy.has(key)) {
        policy.hit(key, ctx);
        if (isListed) stats.listedHits++;
        continue;
      }
      if (isListed) missed = true;
      stats.fetched++;
      if (everFetched.has(key)) stats.refetched++;
      everFetched.add(key);
      fetches.push({ t: f.t, frame: fi, key });
      const r = policy.insert(key, ctx);
      for (const v of r.evicted) {
        resident.delete(v);
        const p = parentOf(v);
        if (p >= 0) children.set(p, (children.get(p) ?? 1) - 1);
      }
      if (r.admitted) {
        resident.add(key);
        const p = parentOf(key);
        if (p >= 0) children.set(p, (children.get(p) ?? 0) + 1);
      }
    }
    if (missed) stats.missFrames++;
  });
  return { stats, fetches };
}

function belady(frames, cap) {
  const seq = [];
  frames.forEach((f, fi) => {
    for (const key of f.ordered) seq.push({ key, listed: f.listed.has(key), frame: fi });
  });
  const next = new Array(seq.length);
  const last = new Map();
  for (let i = seq.length - 1; i >= 0; i--) {
    next[i] = last.get(seq[i].key) ?? Infinity;
    last.set(seq[i].key, i);
  }
  const resident = new Map();
  const everFetched = new Set();
  const stats = { listed: 0, listedHits: 0, missFrames: 0, fetched: 0, refetched: 0, frames: frames.length };
  const missedFrames = new Set();
  seq.forEach((a, i) => {
    if (a.listed) stats.listed++;
    if (resident.has(a.key)) {
      resident.set(a.key, next[i]);
      if (a.listed) stats.listedHits++;
      return;
    }
    if (a.listed) missedFrames.add(a.frame);
    stats.fetched++;
    if (everFetched.has(a.key)) stats.refetched++;
    everFetched.add(a.key);
    if (resident.size >= cap) {
      let far = -1;
      let farNext = -1;
      for (const [k, n] of resident) if (n > farNext) ((farNext = n), (far = k));
      if (next[i] >= farNext) return;
      resident.delete(far);
    }
    resident.set(a.key, next[i]);
  });
  stats.missFrames = missedFrames.size;
  return { stats };
}

const policies = [
  ['LRU', (c) => new LruPolicy(c), false],
  ['LRU + hierarchy', (c) => new LruPolicy(c), true],
  ['SLRU', (c) => new SlruPolicy(c), false],
  ['W-TinyLFU', (c) => new TinyLfuPolicy(c), false],
  ['Spatial score (lambda 3) + hierarchy', (c) => new SpatialPolicy(c, 3), true],
  ['Spatial score (lambda 30) + hierarchy', (c) => new SpatialPolicy(c, 30), true],
];
const capacities = [450, 192, 96, 48];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const result = { tileBytes, traces: files, uniqueTiles: prepared.map((fr) => new Set(fr.flatMap((f) => f.ordered)).size), frames: prepared.map((fr) => fr.length), policies: [], cdn: [], layout: [] };

console.log(`# Replay: ${files.length} traces, frames ${result.frames.join('/')}, unique tiles (without the ${pinned.size} pinned) ${result.uniqueTiles.join('/')}, tile ${tileBytes} B\n`);
console.log('## Cache policies (mean over traces)\n');
console.log('| Capacity | Policy | Hit rate | Miss frames | Tiles fetched | Tiles fetched again | MB fetched again |');
console.log('| --- | --- | --- | --- | --- | --- | --- |');
for (const cap of capacities) {
  const rows = [...policies.map(([name, make, hier]) => [name, prepared.map((fr) => simulate(make, fr, cap, { hier }).stats)]), ['Belady OPT (upper bound)', prepared.map((fr) => belady(fr, cap).stats)]];
  for (const [name, runs] of rows) {
    const hr = mean(runs.map((s) => s.listedHits / s.listed));
    const mf = mean(runs.map((s) => s.missFrames / s.frames));
    const row = { cap, name, hitRate: hr, missFrames: mf, fetched: mean(runs.map((s) => s.fetched)), refetched: mean(runs.map((s) => s.refetched)) };
    result.policies.push(row);
    console.log(`| ${cap} | ${name} | ${(hr * 100).toFixed(1)} % | ${(mf * 100).toFixed(1)} % | ${row.fetched.toFixed(0)} | ${row.refetched.toFixed(0)} | ${((row.refetched * tileBytes) / 1e6).toFixed(2)} |`);
  }
}

const userFetches = prepared.map((fr) => simulate((c) => new LruPolicy(c), fr, 450, { hier: true }).fetches);
const interleave = (users, layout) => {
  const events = [];
  users.forEach((fs, u) => fs.forEach((f) => events.push({ ...f, user: u, offset: layout(f.key) })));
  return events.sort((a, b) => a.t - b.t || a.user - b.user);
};
const blocksOf = (offset, B) => {
  const out = [];
  for (let b = Math.floor(offset / B); b <= Math.floor((offset + tileBytes - 1) / B); b++) out.push(b);
  return out;
};
const firstBlockBlocks = (B) => Array.from({ length: Math.ceil(firstBlockBytes / B) }, (_, i) => i);
const blockSizes = [16384, 65536, 262144, 1048576, 4194304];

function cdnModel(users, layout, B) {
  const events = interleave(users, layout);
  const seenCdn = new Set();
  let requests = 0;
  let origin = 0;
  for (const u of users.keys()) for (const b of firstBlockBlocks(B)) (requests++, seenCdn.has(b) ? 0 : (seenCdn.add(b), origin++));
  for (const e of events) for (const b of blocksOf(e.offset, B)) (requests++, seenCdn.has(b) ? 0 : (seenCdn.add(b), origin++));
  const clientBlock = users.map((fs) => {
    const have = new Set(firstBlockBlocks(B));
    let reqs = 0;
    for (const f of fs) for (const b of blocksOf(layout(f.key), B)) if (!have.has(b)) (have.add(b), reqs++);
    return reqs;
  });
  const tileFetches = mean(users.map((fs) => fs.length));
  const rangeRequests = mean(
    users.map((fs) => {
      const byFrame = new Map();
      for (const f of fs) (byFrame.get(f.frame) ?? byFrame.set(f.frame, []).get(f.frame)).push(layout(f.key));
      let n = 0;
      for (const offs of byFrame.values()) {
        offs.sort((a, b) => a - b);
        n += 1 + offs.slice(1).filter((o, i) => o !== offs[i] + tileBytes).length;
      }
      return n;
    }),
  );
  return { B, cdnHit: 1 - origin / requests, originMB: (origin * B) / 1e6, requestsPerUser: mean(clientBlock), blockMBPerUser: (mean(clientBlock) * B) / 1e6, tileFetches, rangeRequests, tileMB: (tileFetches * tileBytes) / 1e6 };
}

console.log('\n## CDN model and aligned blocks (Morton layout of the v2 archive, all users, LRU 450 + hierarchy per user)\n');
console.log(`Users: ${users0().length}. A user fetch = a tile miss. CDN hit = repeat of a block over all users' requests (infinite CDN cache). Client block mode = the client requests whole aligned blocks and keeps them.\n`);
function users0() {
  return userFetches;
}
console.log('| Block | CDN hit rate | Origin MB (all users) | Block requests per user | MB per user (block mode) | Tile fetches per user | Range requests per user (merged per frame) | MB per user (tile mode) |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- |');
for (const B of blockSizes) {
  const r = cdnModel(userFetches, mortonOffset, B);
  result.cdn.push(r);
  console.log(`| ${B / 1024} KiB | ${(r.cdnHit * 100).toFixed(1)} % | ${r.originMB.toFixed(1)} | ${r.requestsPerUser.toFixed(0)} | ${r.blockMBPerUser.toFixed(1)} | ${r.tileFetches.toFixed(0)} | ${r.rangeRequests.toFixed(0)} | ${r.tileMB.toFixed(1)} |`);
}

const train = Math.max(1, Math.floor(files.length / 2));
const order = new Map();
for (const fr of prepared.slice(0, train))
  for (const f of fr) for (const k of f.ordered) if (!order.has(k)) order.set(k, order.size);
const unseen = [];
for (let k = 0; k <= levels[levelCount - 1].first; k++) if (!order.has(k) && !pinned.has(k)) unseen.push(k);
unseen.sort((a, b) => levelOf(b) - levelOf(a) || mortonOffset(a) - mortonOffset(b));
for (const k of unseen) order.set(k, order.size);
const recordedOffset = (key) => firstBlockBytes + (order.get(key) ?? 0) * tileBytes;
const mortonRest = (key) => (pinned.has(key) ? mortonOffset(key) : mortonOffset(key));
const test = userFetches.slice(train);
console.log(`\n## Layout from recorded access (built from traces 0..${train - 1}, tested on traces ${train}..${files.length - 1})\n`);
console.log('| Layout | Block | CDN hit rate (test users) | Block requests per user | MB per user (block mode) | Range requests per user (merged per frame) |');
console.log('| --- | --- | --- | --- | --- | --- |');
for (const B of [65536, 262144, 1048576]) {
  for (const [name, layout] of [['Morton by level', mortonRest], ['First-touch order of training paths', (k) => (pinned.has(k) ? mortonOffset(k) : recordedOffset(k))]]) {
    const r = cdnModel(test, layout, B);
    result.layout.push({ name, ...r });
    console.log(`| ${name} | ${B / 1024} KiB | ${(r.cdnHit * 100).toFixed(1)} % | ${r.requestsPerUser.toFixed(0)} | ${r.blockMBPerUser.toFixed(1)} | ${r.rangeRequests.toFixed(0)} |`);
  }
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(result, null, 1));
