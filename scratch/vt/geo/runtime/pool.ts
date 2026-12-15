import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { type Tile, type Tileset, tileBytes } from './format';

export class TilePool {
  readonly vertexBuffer: GPUBuffer;
  readonly indexBuffer: GPUBuffer;
  readonly slotOf = new Map<number, number>();
  private free: number[] = [];
  private lastUsed = new Map<number, number>();
  evictions = 0;
  decodeMs = 0;
  uploaded = 0;
  uploadedBytes = 0;

  constructor(
    private device: GPUDevice,
    private set: Tileset,
    readonly slots: number,
  ) {
    this.vertexBuffer = device.createBuffer({ size: slots * set.slotVerts * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.indexBuffer = device.createBuffer({ size: slots * set.slotTris * 12, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    for (let i = slots - 1; i >= 0; i--) this.free.push(i);
  }

  resident = (t: Tile) => this.slotOf.has(t.index);

  touch(t: Tile, frame: number) {
    this.lastUsed.set(t.index, frame);
  }

  slotFirstIndex(t: Tile) {
    return this.slotOf.get(t.index)! * this.set.slotTris * 3;
  }

  private evict(frame: number, protectedTiles: Set<number>) {
    let victim: Tile | null = null;
    let age = -1;
    for (const index of this.slotOf.keys()) {
      const tile = this.set.tiles[index];
      if (protectedTiles.has(index) || tile.level <= 1) continue;
      if (tile.children.some((c) => this.slotOf.has(c.index))) continue;
      const a = frame - (this.lastUsed.get(index) ?? 0);
      if (a > age) {
        age = a;
        victim = tile;
      }
    }
    if (!victim || age < 2) return false;
    this.free.push(this.slotOf.get(victim.index)!);
    this.slotOf.delete(victim.index);
    this.evictions++;
    return true;
  }

  upload(tile: Tile, slice: (chunk: number, local: number, length: number) => Uint8Array | null, frame: number, protectedTiles: Set<number>) {
    if (this.slotOf.has(tile.index)) return true;
    const bytes = tileBytes(this.set, tile, slice);
    if (!bytes) return false;
    if (this.free.length === 0 && !this.evict(frame, protectedTiles)) return false;
    const slot = this.free.pop()!;
    const t0 = performance.now();
    const vertices = new Uint8Array(tile.vcount * 8);
    MeshoptDecoder.decodeVertexBuffer(vertices, tile.vcount, 8, bytes.subarray(0, tile.vbytes));
    const raw = new Uint8Array(tile.tcount * 3 * 2);
    MeshoptDecoder.decodeIndexBuffer(raw, tile.tcount * 3, 2, bytes.subarray(tile.vbytes));
    const short = new Uint16Array(raw.buffer);
    const indices = new Uint32Array(short.length);
    const base = slot * this.set.slotVerts;
    for (let i = 0; i < short.length; i++) indices[i] = short[i] + base;
    this.decodeMs += performance.now() - t0;
    this.device.queue.writeBuffer(this.vertexBuffer, slot * this.set.slotVerts * 8, vertices);
    this.device.queue.writeBuffer(this.indexBuffer, slot * this.set.slotTris * 12, indices);
    this.slotOf.set(tile.index, slot);
    this.lastUsed.set(tile.index, frame);
    this.uploaded++;
    this.uploadedBytes += vertices.length + indices.length * 4;
    return true;
  }
}
