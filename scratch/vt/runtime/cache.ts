import type { Archive, TileRef } from './archive';

export interface CacheConfig {
  atlasSize: number;
  layers: number;
}

export class PhysicalCache {
  readonly stride: number;
  readonly perSide: number;
  readonly slotCount: number;
  readonly atlas: GPUTexture;
  readonly pageTable: GPUTexture;
  private pageData: Uint8Array[] = [];
  private pageDirty: boolean[] = [];
  private slotKey: Int32Array;
  private slotUsed: Float64Array;
  private freeSlots: number[] = [];
  private pinned = new Set<number>();
  resident = new Map<number, number>();
  evictions = 0;

  constructor(readonly device: GPUDevice, readonly archive: Archive, readonly config: CacheConfig) {
    this.stride = archive.payload + 2 * archive.border;
    this.perSide = Math.floor(config.atlasSize / this.stride);
    this.slotCount = this.perSide * this.perSide * config.layers;
    this.slotKey = new Int32Array(this.slotCount).fill(-1);
    this.slotUsed = new Float64Array(this.slotCount);
    for (let s = this.slotCount - 1; s >= 0; s--) this.freeSlots.push(s);
    this.atlas = device.createTexture({
      size: [config.atlasSize, config.atlasSize, config.layers],
      format: archive.codec === 3 ? 'bc7-rgba-unorm-srgb' : 'rgba8unorm-srgb',
      usage: archive.codec === 3 ? GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST : GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const levels = archive.levels;
    this.pageTable = device.createTexture({
      size: [levels[0].tilesX, levels[0].tilesY],
      mipLevelCount: levels.length,
      format: 'rgba8uint',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    levels.forEach((l, i) => {
      this.pageData.push(new Uint8Array(l.tilesX * l.tilesY * 4));
      this.pageDirty.push(true);
    });
    this.flushPageTable();
  }

  pin(key: number) {
    this.pinned.add(key);
  }

  isResident(key: number) {
    return this.resident.has(key);
  }

  touch(key: number, frame: number) {
    const slot = this.resident.get(key);
    if (slot !== undefined) this.slotUsed[slot] = frame;
  }

  allocate(key: number, frame: number): number | null {
    let slot = this.freeSlots.pop();
    if (slot === undefined) {
      let best = -1;
      let bestUsed = Infinity;
      for (let s = 0; s < this.slotCount; s++) {
        const k = this.slotKey[s];
        if (k >= 0 && !this.pinned.has(k) && this.slotUsed[s] < bestUsed) {
          bestUsed = this.slotUsed[s];
          best = s;
        }
      }
      if (best < 0 || bestUsed >= frame) return null;
      this.evict(best);
      slot = best;
    }
    this.slotKey[slot] = key;
    this.slotUsed[slot] = frame;
    this.resident.set(key, slot);
    return slot;
  }

  private setPage(ref: TileRef, slot: number | null) {
    const l = this.archive.levels[ref.level];
    const o = (ref.ty * l.tilesX + ref.tx) * 4;
    const d = this.pageData[ref.level];
    if (slot === null) {
      d[o + 3] = 0;
    } else {
      const perLayer = this.perSide * this.perSide;
      const layer = Math.floor(slot / perLayer);
      const inLayer = slot % perLayer;
      d[o] = inLayer % this.perSide;
      d[o + 1] = Math.floor(inLayer / this.perSide);
      d[o + 2] = layer;
      d[o + 3] = 1;
    }
    this.pageDirty[ref.level] = true;
  }

  private evict(slot: number) {
    const key = this.slotKey[slot];
    this.resident.delete(key);
    this.setPage(this.archive.tile(key), null);
    this.slotKey[slot] = -1;
    this.evictions++;
  }

  slotOrigin(slot: number): [number, number, number] {
    const perLayer = this.perSide * this.perSide;
    const inLayer = slot % this.perSide;
    const row = Math.floor((slot % perLayer) / this.perSide);
    return [inLayer * this.stride, row * this.stride, Math.floor(slot / perLayer)];
  }

  publish(ref: TileRef, slot: number) {
    this.setPage(ref, slot);
  }

  flushPageTable() {
    this.archive.levels.forEach((l, i) => {
      if (!this.pageDirty[i]) return;
      this.pageDirty[i] = false;
      this.device.queue.writeTexture(
        { texture: this.pageTable, mipLevel: i },
        this.pageData[i],
        { bytesPerRow: l.tilesX * 4 },
        [l.tilesX, l.tilesY],
      );
    });
  }
}
