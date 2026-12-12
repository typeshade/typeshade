export interface Tile {
  index: number;
  bit: number;
  level: number;
  morton: number;
  offset: number;
  length: number;
  error: number;
  vcount: number;
  tcount: number;
  vbytes: number;
  lo: [number, number, number];
  hi: [number, number, number];
  parent: Tile | null;
  children: Tile[];
  chunk: number;
}

export interface Tileset {
  chunkBytes: number;
  levelCount: number;
  fileSize: number;
  boundsMin: [number, number, number];
  boundsStep: [number, number, number];
  side: number;
  fullTris: number;
  fullVerts: number;
  slotVerts: number;
  slotTris: number;
  tiles: Tile[];
  root: Tile;
  firstBlock: Uint8Array;
}

export const levelBase = (level: number) => (8 ** level - 1) / 7;

export function parseFirstBlock(buffer: ArrayBuffer): Tileset {
  const view = new DataView(buffer);
  const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, 8));
  if (magic !== 'TSGEO001') throw new Error(`bad magic ${magic}`);
  const chunkBytes = view.getUint32(12, true);
  const levelCount = view.getUint32(16, true);
  const tileCount = view.getUint32(20, true);
  const availOffset = view.getUint32(24, true);
  const tableOffset = view.getUint32(28, true);
  const fileSize = view.getUint32(32, true);
  const boundsMin = [0, 1, 2].map((k) => view.getFloat32(36 + k * 4, true)) as [number, number, number];
  const boundsStep = [0, 1, 2].map((k) => view.getFloat32(48 + k * 4, true)) as [number, number, number];
  const subtreeCount = view.getUint32(80, true);
  const depth = view.getUint32(84, true);
  const bits: number[] = [];
  for (let i = 0; i < subtreeCount; i++) {
    const key = view.getUint32(availOffset + i * 16, true);
    let rootLevel = 0;
    while (key >= levelBase(rootLevel + depth)) rootLevel += depth;
    const rootMorton = key - levelBase(rootLevel);
    for (let local = 0; local < levelBase(depth); local++) {
      const word = view.getUint32(availOffset + i * 16 + 4 + (local >> 5) * 4, true);
      if (!((word >>> (local & 31)) & 1)) continue;
      let l = 0;
      while (local >= levelBase(l + 1)) l++;
      bits.push(levelBase(rootLevel + l) + rootMorton * 8 ** l + (local - levelBase(l)));
    }
  }
  bits.sort((a, b) => a - b);
  const bitToTile = new Map<number, number>();
  const tiles: Tile[] = [];
  let level = 0;
  for (const bit of bits) {
    while (bit >= levelBase(level + 1)) level++;
    const e = tableOffset + tiles.length * 32;
    const packed = view.getUint32(e + 12, true);
    const lo = [0, 1, 2].map((k) => boundsMin[k] + view.getUint16(e + 16 + k * 2, true) * boundsStep[k]) as [number, number, number];
    const hi = [0, 1, 2].map((k) => boundsMin[k] + view.getUint16(e + 22 + k * 2, true) * boundsStep[k]) as [number, number, number];
    const offset = view.getUint32(e, true);
    const length = view.getUint32(e + 4, true);
    const tile: Tile = {
      index: tiles.length,
      bit,
      level,
      morton: bit - levelBase(level),
      offset,
      length,
      error: view.getFloat32(e + 8, true),
      vcount: packed & 0xffff,
      tcount: packed >>> 16,
      vbytes: view.getUint32(e + 28, true),
      lo,
      hi,
      parent: null,
      children: [],
      chunk: Math.floor(offset / chunkBytes),
    };
    bitToTile.set(bit, tile.index);
    tiles.push(tile);
  }
  if (tiles.length !== tileCount) throw new Error(`availability lists ${tiles.length} tiles, header says ${tileCount}`);
  for (const t of tiles) {
    if (t.level === 0) continue;
    const parentBit = levelBase(t.level - 1) + Math.floor(t.morton / 8);
    const parent = tiles[bitToTile.get(parentBit)!];
    t.parent = parent;
    parent.children.push(t);
  }
  return {
    chunkBytes,
    levelCount,
    fileSize,
    boundsMin,
    boundsStep,
    side: view.getFloat32(60, true),
    fullTris: view.getUint32(64, true),
    fullVerts: view.getUint32(68, true),
    slotVerts: view.getUint32(72, true),
    slotTris: view.getUint32(76, true),
    tiles,
    root: tiles[0],
    firstBlock: new Uint8Array(buffer),
  };
}

export const tileBytes = (set: Tileset, tile: Tile, slice: (chunk: number, local: number, length: number) => Uint8Array | null): Uint8Array | null =>
  slice(tile.chunk, tile.offset - tile.chunk * set.chunkBytes, tile.length);
