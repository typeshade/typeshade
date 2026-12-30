// Decode placement for tile payloads: sync on the main thread, async inflate on the main thread, or a pool of workers.
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { CODEC_C1, CODEC_C3, type Decoded, type DracoState, type TileShape, decodeDracoTile, inflateRaw, loadDraco } from './codec';

export interface DecodeConfig {
  codec: number;
  mode: 'main' | 'worker';
  workers: number;
}
export interface DecodeRec {
  bytesIn: number;
  bytesOut: number;
  ms: number;
  wall: number;
  where: 'main' | 'worker';
}

export type Plan = 'sync' | 'inflate' | 'worker';

export class TileDecoder {
  readonly plan: Plan;
  readonly recs: DecodeRec[] = [];
  readonly cap: number;
  cbMs = 0;
  onResult: () => void = () => {};
  initMs = 0;
  initEnd = 0;
  workerReadyMs: number[] = [];
  requested = 0;
  wasted = 0;
  private draco: DracoState | null = null;
  private workers: Worker[] = [];
  private load: number[] = [];
  private results = new Map<number, Decoded | Uint8Array>();
  private pending = new Map<number, { at: number; bytesIn: number; worker: number }>();

  constructor(readonly cfg: DecodeConfig) {
    this.plan = cfg.mode === 'worker' ? 'worker' : cfg.codec === CODEC_C1 ? 'inflate' : 'sync';
    this.cap = this.plan === 'worker' ? Math.max(8, 4 * cfg.workers) : 16;
  }

  async init() {
    const t0 = performance.now();
    if (this.plan === 'worker') {
      const ready = Array.from({ length: this.cfg.workers }, (_, i) => {
        const w = new Worker('/decode-worker.js');
        this.workers.push(w);
        this.load.push(0);
        return new Promise<void>((resolve, reject) => {
          w.onerror = (e) => reject(new Error(`worker ${i}: ${e.message}`));
          w.onmessage = (e) => {
            if (e.data.type === 'ready') {
              this.workerReadyMs[i] = performance.now() - t0;
              w.onmessage = (ev) => this.onWorker(i, ev.data);
              resolve();
            }
          };
          w.postMessage({ type: 'init', codec: this.cfg.codec, dracoJs: '/draco_decoder_nodejs.js', dracoWasm: '/draco_decoder.wasm' });
        });
      });
      await Promise.all(ready);
    } else {
      await MeshoptDecoder.ready;
      if (this.cfg.codec === CODEC_C3) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/draco_decoder_nodejs.js';
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('draco script'));
          document.head.appendChild(s);
        });
        this.draco = await loadDraco('/draco_decoder.wasm');
      }
    }
    this.initMs = performance.now() - t0;
    this.initEnd = performance.now();
  }

  private onWorker(i: number, m: any) {
    const c0 = performance.now();
    this.load[i]--;
    const p = this.pending.get(m.id);
    this.pending.delete(m.id);
    if (p) {
      this.results.set(m.id, { vertices: m.vertices, indices: m.indices, ms: m.ms });
      this.recs.push({ bytesIn: p.bytesIn, bytesOut: m.vertices.length + m.indices.length * 2, ms: m.ms, wall: c0 - p.at, where: 'worker' });
    }
    this.cbMs += performance.now() - c0;
    this.onResult();
  }

  decodeSync(bytes: Uint8Array): Decoded & { vcount: number } {
    const d = decodeDracoTile(this.draco!, bytes);
    this.recs.push({ bytesIn: bytes.length, bytesOut: d.vertices.length + d.indices.length * 2, ms: d.ms, wall: d.ms, where: 'main' });
    return d;
  }

  request(key: number, bytes: Uint8Array, t: TileShape): boolean {
    if (this.results.has(key) || this.pending.has(key)) return true;
    if (this.pending.size >= this.cap) return false;
    const at = performance.now();
    this.requested++;
    if (this.plan === 'worker') {
      let w = 0;
      for (let i = 1; i < this.workers.length; i++) if (this.load[i] < this.load[w]) w = i;
      this.load[w]++;
      this.pending.set(key, { at, bytesIn: bytes.length, worker: w });
      this.workers[w].postMessage({ type: 'tile', id: key, bytes: bytes.slice(), vcount: t.vcount, tcount: t.tcount, vbytes: t.vbytes });
    } else {
      this.pending.set(key, { at, bytesIn: bytes.length, worker: -1 });
      inflateRaw(bytes).then((out) => {
        const c0 = performance.now();
        this.pending.delete(key);
        this.results.set(key, out);
        this.recs.push({ bytesIn: bytes.length, bytesOut: out.length, ms: c0 - at, wall: c0 - at, where: 'main' });
        this.cbMs += performance.now() - c0;
      });
    }
    return true;
  }

  take(key: number) {
    return this.results.get(key);
  }
  done(key: number) {
    this.results.delete(key);
  }
  retain(keep: Set<number>) {
    for (const k of [...this.results.keys()])
      if (!keep.has(k)) {
        this.results.delete(k);
        this.wasted++;
      }
  }
  get inFlight() {
    return this.pending.size;
  }
  get held() {
    let n = 0;
    for (const r of this.results.values()) n += r instanceof Uint8Array ? r.length : r.vertices.length + r.indices.length * 2;
    return n;
  }
  terminate() {
    for (const w of this.workers) w.terminate();
  }
}
