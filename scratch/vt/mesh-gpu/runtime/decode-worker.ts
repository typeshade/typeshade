// Classic worker: decodes tile payloads off the main thread. Messages: init {codec, dracoWasm, dracoJs} then tile {id, bytes, vcount, tcount, vbytes}.
import { CODEC_C3, type DracoState, decodePayload, loadDraco } from './codec';
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';

declare const self: any;
let codec = 0;
let draco: DracoState | null = null;

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'init') {
    const t0 = performance.now();
    codec = m.codec;
    await MeshoptDecoder.ready;
    if (codec === CODEC_C3) {
      self.importScripts(m.dracoJs);
      draco = await loadDraco(m.dracoWasm);
    }
    self.postMessage({ type: 'ready', ms: performance.now() - t0, at: performance.now() + performance.timeOrigin });
    return;
  }
  const t0 = performance.now();
  const d = await decodePayload(codec, m.bytes, m, draco);
  self.postMessage({ type: 'tile', id: m.id, vertices: d.vertices, indices: d.indices, ms: d.ms, busy: performance.now() - t0 }, [d.vertices.buffer, d.indices.buffer]);
};
