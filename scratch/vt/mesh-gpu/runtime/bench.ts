// Decode micro-benchmark in the browser (no GPU): per-tile cost on the main thread, inflate wall time, worker-pool throughput, main-thread availability.
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { parseFirstBlock } from '../../geo/runtime/format';
import { CODEC_C1, CODEC_C3, decodeDracoTile, decodeMeshopt, inflateRaw, loadDraco } from './codec';
import { TileDecoder } from './tile-decoder';

const params = new URLSearchParams(location.search);
const codec = Number(params.get('codec') ?? 0);
const poolSizes = (params.get('workers') ?? '2,4').split(',').map(Number);
const reps = Number(params.get('reps') ?? 3);
const q = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

async function probe(ms: number) {
  const ch = new MessageChannel();
  let loops = 0;
  const end = performance.now() + ms;
  await new Promise<void>((done) => {
    ch.port1.onmessage = () => {
      loops++;
      if (performance.now() >= end) done();
      else ch.port2.postMessage(0);
    };
    ch.port2.postMessage(0);
  });
  return loops / ms;
}

async function run() {
  const first = await (await fetch('/scene.bin?boot=1', { headers: { Range: 'bytes=0-262143' } })).arrayBuffer();
  const set = parseFirstBlock(first.slice(0));
  const front = Math.min(...set.tiles.map((t) => t.offset));
  const view = new DataView(first);
  const T = view.getUint32(front + 12, true);
  const hdrCodec = view.getUint32(88, true);
  const tiles = set.tiles;
  const payload: Uint8Array[] = [];
  for (let i = 0; i < T; i++) {
    const off = view.getUint32(front + 16 + i * 4, true);
    const r = await fetch('/scene.bin?bench=1', { headers: { Range: `bytes=${off}-${off + tiles[i].length - 1}` } });
    payload.push(new Uint8Array(await r.arrayBuffer()));
  }
  const bytesIn = sum(payload.map((p) => p.length));
  const out: Record<string, unknown> = { codec, hdrCodec, tiles: T, bytesIn };
  const startup: Record<string, number> = {};

  let t0 = performance.now();
  await MeshoptDecoder.ready;
  startup.meshoptMs = performance.now() - t0;
  let draco: Awaited<ReturnType<typeof loadDraco>> | null = null;
  if (codec === CODEC_C3) {
    t0 = performance.now();
    await new Promise<void>((resolve) => {
      const s = document.createElement('script');
      s.src = '/draco_decoder_nodejs.js';
      s.onload = () => resolve();
      document.head.appendChild(s);
    });
    draco = await loadDraco('/draco_decoder.wasm');
    startup.dracoMainMs = performance.now() - t0;
  }
  out.startup = startup;

  let inflated: Uint8Array[] = payload;
  const wall: number[] = [];
  if (codec === CODEC_C1) {
    inflated = [];
    for (const p of payload) {
      const a = performance.now();
      inflated.push(await inflateRaw(p));
      wall.push(performance.now() - a);
    }
    for (let i = 0; i < T; i++) {
      const a = performance.now();
      await inflateRaw(payload[i]);
      wall[i] = performance.now() - a;
    }
    out.inflateWallMs = { median: q(wall, 0.5), p95: q(wall, 0.95), mean: sum(wall) / T, perMBIn: (sum(wall) / (bytesIn / 1e6)), perMBOut: sum(wall) / (sum(inflated.map((p) => p.length)) / 1e6) };
    const base = await probe(300);
    const burst = (async () => {
      const a = performance.now();
      for (let r = 0; r < 2; r++) for (let s = 0; s < T; s += 16) await Promise.all(payload.slice(s, s + 16).map(inflateRaw));
      return performance.now() - a;
    })();
    const during = await probe(200);
    const total = await burst;
    out.inflateBurst = { totalMs: total, tilesPerS: (2 * T) / (total / 1000), availabilityDuring: during / base, baseLoopsPerMs: base };
  }

  const rawOut = () => {
    const per: number[] = [];
    const run = (p: Uint8Array, i: number) => (codec === CODEC_C3 ? decodeDracoTile(draco!, p) : decodeMeshopt(p, tiles[i]));
    for (let i = 0; i < T; i++) {
      const REP = 20;
      const a = performance.now();
      for (let k = 0; k < REP; k++) run(inflated[i], i);
      per.push((performance.now() - a) / REP);
    }
    return per;
  };
  rawOut();
  const per = rawOut();
  const rawBytes = sum(tiles.map((t) => t.vcount * 8 + t.tcount * 6));
  out.syncDecode = { medianMs: q(per, 0.5), p95Ms: q(per, 0.95), meanMs: sum(per) / T, totalMs: sum(per), perMBIn: sum(per) / (bytesIn / 1e6), perMBRaw: sum(per) / (rawBytes / 1e6), perTileOverLevel: [...new Set(tiles.map((t) => t.level))].map((l) => ({ level: l, meanMs: sum(per.filter((_, i) => tiles[i].level === l)) / tiles.filter((t) => t.level === l).length })) };

  const pools: Record<string, unknown>[] = [];
  for (const n of poolSizes) {
    const dec = new TileDecoder({ codec, mode: 'worker', workers: n });
    t0 = performance.now();
    await dec.init();
    const ready = performance.now() - t0;
    const base = await probe(300);
    let main = 0;
    let wake: (() => void) | null = null;
    dec.onResult = () => wake?.();
    const work = (async () => {
      const a = performance.now();
      const total = T * reps;
      let next = 0;
      let finished = 0;
      let outstanding: number[] = [];
      while (finished < total) {
        for (;;) {
          if (next >= total) break;
          const c = performance.now();
          const ok = dec.request(next, payload[next % T], tiles[next % T]);
          main += performance.now() - c;
          if (!ok) break;
          outstanding.push(next++);
        }
        outstanding = outstanding.filter((k) => {
          if (!dec.take(k)) return true;
          dec.done(k);
          finished++;
          return false;
        });
        if (finished < total) await new Promise<void>((r) => (wake = r));
      }
      return performance.now() - a;
    })();
    const during = await probe(200);
    const total = await work;
    const recs = dec.recs;
    pools.push({ workers: n, readyMs: ready, workerReadyMs: dec.workerReadyMs, totalMs: total, tilesPerS: (T * reps) / (total / 1000), mbPerS: (bytesIn * reps) / 1e6 / (total / 1000), availabilityDuring: during / base, mainPostMs: main, handlerMs: dec.cbMs, inWorkerMedianMs: q(recs.map((r) => r.ms), 0.5), inWorkerP95Ms: q(recs.map((r) => r.ms), 0.95), inWorkerMeanMs: sum(recs.map((r) => r.ms)) / recs.length, roundTripMedianMs: q(recs.map((r) => r.wall), 0.5), roundTripP95Ms: q(recs.map((r) => r.wall), 0.95) });
    dec.terminate();
  }
  out.pools = pools;
  return out;
}

run().then(
  (r) => ((window as any).benchResult = r),
  (e) => ((window as any).benchResult = { error: String(e?.stack ?? e) }),
);
