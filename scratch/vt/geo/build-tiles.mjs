import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const gltfPath = opt('gltf', '');
const outDir = opt('out', 'out/data');
const LEAF = Number(opt('leaf', '4096'));
const CHUNK = Number(opt('chunk', '262144'));
const MAX_LEVEL = Number(opt('max-level', '6'));
const lock = !args.includes('--no-lock');
const ratio = Number(opt('ratio', '0.5'));
if (!gltfPath) {
  console.error('usage: node build-tiles.mjs --gltf <file.gltf> --out <dir> [--leaf 4096] [--chunk 262144] [--no-lock]');
  process.exit(2);
}

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);

const gltf = JSON.parse(readFileSync(gltfPath, 'utf8'));
const buffers = gltf.buffers.map((b) => readFileSync(join(dirname(gltfPath), b.uri)));
const accessor = (i) => {
  const a = gltf.accessors[i];
  const view = gltf.bufferViews[a.bufferView];
  const bytes = buffers[view.buffer];
  const offset = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const length = a.count * comps;
  const copy = bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + length * (a.componentType === 5126 || a.componentType === 5125 ? 4 : 2));
  const array = a.componentType === 5126 ? new Float32Array(copy) : a.componentType === 5125 ? new Uint32Array(copy) : new Uint16Array(copy);
  return { array, count: a.count };
};

const merged = { positions: [], normals: [], indices: [] };
let vertexBase = 0;
for (const mesh of gltf.meshes) {
  for (const prim of mesh.primitives) {
    const pos = accessor(prim.attributes.POSITION).array;
    const nor = accessor(prim.attributes.NORMAL).array;
    const idx = accessor(prim.indices).array;
    merged.positions.push(pos);
    merged.normals.push(nor);
    merged.indices.push(Uint32Array.from(idx, (v) => v + vertexBase));
    vertexBase += pos.length / 3;
  }
}
const cat = (arrays, Type) => {
  const out = new Type(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) {
    out.set(a, o);
    o += a.length;
  }
  return out;
};
const rawPositions = cat(merged.positions, Float32Array);
const rawNormals = cat(merged.normals, Float32Array);
const rawIndices = cat(merged.indices, Uint32Array);
const rawVertexCount = rawPositions.length / 3;
console.log(`source: ${rawVertexCount} vertices, ${rawIndices.length / 3} triangles`);

const min = [Infinity, Infinity, Infinity];
const max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < rawVertexCount; i++)
  for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], rawPositions[i * 3 + k]);
    max[k] = Math.max(max[k], rawPositions[i * 3 + k]);
  }
const step = [0, 1, 2].map((k) => Math.fround((max[k] - min[k]) / 65535));
const minF = min.map(Math.fround);

const weldMap = new Map();
const remap = new Uint32Array(rawVertexCount);
const qList = [];
const nSum = [];
for (let i = 0; i < rawVertexCount; i++) {
  const q = [0, 1, 2].map((k) => Math.round((rawPositions[i * 3 + k] - min[k]) / (step[k] || 1)));
  const key = q[0] + q[1] * 65536 + q[2] * 4294967296;
  let id = weldMap.get(key);
  if (id === undefined) {
    id = qList.length / 3;
    weldMap.set(key, id);
    qList.push(q[0], q[1], q[2]);
    nSum.push(0, 0, 0);
  }
  remap[i] = id;
  for (let k = 0; k < 3; k++) nSum[id * 3 + k] += rawNormals[i * 3 + k];
}
const vertexCount = qList.length / 3;
const lattice = Uint16Array.from(qList);
const positions = new Float32Array(vertexCount * 3);
for (let i = 0; i < vertexCount; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = Math.fround(minF[k] + lattice[i * 3 + k] * step[k]);
const octBytes = new Uint8Array(vertexCount * 2);
const signNotZero = (v) => (v >= 0 ? 1 : -1);
for (let i = 0; i < vertexCount; i++) {
  let nx = nSum[i * 3];
  let ny = nSum[i * 3 + 1];
  let nz = nSum[i * 3 + 2];
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  const l1 = Math.abs(nx) + Math.abs(ny) + Math.abs(nz);
  let ex = nx / l1;
  let ey = ny / l1;
  if (nz < 0) {
    const tx = (1 - Math.abs(ey)) * signNotZero(ex);
    const ty = (1 - Math.abs(ex)) * signNotZero(ey);
    ex = tx;
    ey = ty;
  }
  octBytes[i * 2] = Math.max(0, Math.min(255, Math.round((ex + 1) * 127.5)));
  octBytes[i * 2 + 1] = Math.max(0, Math.min(255, Math.round((ey + 1) * 127.5)));
}

const triList = [];
for (let t = 0; t < rawIndices.length; t += 3) {
  const a = remap[rawIndices[t]];
  const b = remap[rawIndices[t + 1]];
  const c = remap[rawIndices[t + 2]];
  if (a !== b && b !== c && a !== c) triList.push(a, b, c);
}
const allIndices = Uint32Array.from(triList);
const fullTris = allIndices.length / 3;
console.log(`welded: ${vertexCount} vertices, ${fullTris} triangles (lattice step ${step.map((s) => (s * 1000).toFixed(3)).join(', ')} mm)`);

const side = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
const cellOf = (x, y, z, level) => {
  const n = 1 << level;
  const f = (v, k) => Math.min(n - 1, Math.max(0, Math.floor(((v - min[k]) / side) * n)));
  return [f(x, 0), f(y, 1), f(z, 2)];
};
const morton3 = (x, y, z, level) => {
  let m = 0;
  for (let b = level - 1; b >= 0; b--) m = m * 8 + (((x >> b) & 1) | (((y >> b) & 1) << 1) | (((z >> b) & 1) << 2));
  return m;
};
const centroid = new Float32Array((allIndices.length / 3) * 3);
for (let t = 0; t < allIndices.length / 3; t++)
  for (let k = 0; k < 3; k++) centroid[t * 3 + k] = (positions[allIndices[t * 3] * 3 + k] + positions[allIndices[t * 3 + 1] * 3 + k] + positions[allIndices[t * 3 + 2] * 3 + k]) / 3;

const tiles = [];
const buildNode = (level, m, tris) => {
  const node = { level, morton: m, tris: tris.length };
  const childTris = tris.length > LEAF && level < MAX_LEVEL ? Array.from({ length: 8 }, () => []) : null;
  if (childTris) {
    for (const t of tris) {
      const c = cellOf(centroid[t * 3], centroid[t * 3 + 1], centroid[t * 3 + 2], level + 1);
      childTris[morton3(c[0], c[1], c[2], level + 1) & 7].push(t);
    }
    const kids = [];
    for (let o = 0; o < 8; o++) if (childTris[o].length) kids.push(buildNode(level + 1, m * 8 + o, childTris[o]));
    if (kids.length >= 1) {
      node.children = kids;
      const joined = cat(kids.map((k) => k.indices), Uint32Array);
      const total = joined.length / 3;
      const target = Math.max(1, Math.min(LEAF, Math.floor(total * ratio))) * 3;
      const flags = lock ? ['LockBorder', 'ErrorAbsolute'] : ['ErrorAbsolute'];
      const [simplified, error] = MeshoptSimplifier.simplify(joined, positions, 3, target, 1e9, flags);
      node.indices = simplified;
      node.error = error + Math.max(...kids.map((k) => k.error));
      node.fromTris = total;
      tiles.push(node);
      return node;
    }
  }
  node.indices = Uint32Array.from(tris.flatMap((t) => [allIndices[t * 3], allIndices[t * 3 + 1], allIndices[t * 3 + 2]]));
  node.error = 0;
  node.leaf = true;
  tiles.push(node);
  return node;
};

const rootTris = Array.from({ length: fullTris }, (_, i) => i);
const root = buildNode(0, 0, rootTris);
console.log(`tiles: ${tiles.length}, root error ${root.error.toFixed(4)}`);

const boundaryEdges = (indexLists) => {
  const count = new Map();
  for (const list of indexLists)
    for (let i = 0; i < list.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = list[i + k];
        const b = list[i + ((k + 1) % 3)];
        const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
        count.set(key, (count.get(key) ?? 0) + 1);
      }
  let open = 0;
  for (const n of count.values()) if (n === 1) open++;
  return open;
};
const fullBoundary = boundaryEdges([allIndices]);
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const randomCutBoundary = [];
for (let seed = 1; seed <= 20; seed++) {
  const rand = mulberry(seed);
  const stop = 0.15 + 0.7 * rand();
  const picked = [];
  const walk = (node) => {
    if (!node.children || rand() < stop * (node.level === 0 ? 0 : 1)) picked.push(node.indices);
    else for (const k of node.children) walk(k);
  };
  walk(root);
  randomCutBoundary.push(boundaryEdges(picked));
}
console.log(`open edges: full mesh ${fullBoundary}, random mixed-level cuts ${randomCutBoundary.join(' ')}`);

const levelCount = Math.max(...tiles.map((t) => t.level)) + 1;
const levelBase = (l) => (8 ** l - 1) / 7;
const bitCount = levelBase(levelCount);
const bitIndex = (t) => levelBase(t.level) + t.morton;
tiles.sort((a, b) => bitIndex(a) - bitIndex(b));

const encodeTile = (tile) => {
  const used = new Map();
  const local = [];
  const idx = new Uint32Array(tile.indices.length);
  for (let i = 0; i < idx.length; i++) {
    const v = tile.indices[i];
    let l = used.get(v);
    if (l === undefined) {
      l = local.length;
      used.set(v, l);
      local.push(v);
    }
    idx[i] = l;
  }
  const [reorderRemap, unique] = MeshoptEncoder.reorderMesh(idx, true, false);
  const order = new Uint32Array(unique);
  for (let i = 0; i < local.length; i++) if (reorderRemap[i] !== 0xffffffff) order[reorderRemap[i]] = local[i];
  const vb = new Uint8Array(unique * 8);
  const dv = new DataView(vb.buffer);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < unique; i++) {
    const g = order[i];
    const q = [lattice[g * 3], lattice[g * 3 + 1], lattice[g * 3 + 2]];
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], q[k]);
      hi[k] = Math.max(hi[k], q[k]);
    }
    dv.setUint16(i * 8, q[0], true);
    dv.setUint16(i * 8 + 2, q[1], true);
    dv.setUint16(i * 8 + 4, q[2], true);
    dv.setUint8(i * 8 + 6, octBytes[g * 2]);
    dv.setUint8(i * 8 + 7, octBytes[g * 2 + 1]);
  }
  const ib = new Uint8Array(idx.length * 2);
  new Uint16Array(ib.buffer).set(idx);
  const encodedV = MeshoptEncoder.encodeVertexBuffer(vb, unique, 8);
  const encodedI = MeshoptEncoder.encodeIndexBuffer(ib, idx.length, 2);
  const data = new Uint8Array(encodedV.length + encodedI.length);
  data.set(encodedV, 0);
  data.set(encodedI, encodedV.length);
  return { data, vbytes: encodedV.length, vcount: unique, tcount: idx.length / 3, lo, hi, rawBytes: vb.length + ib.length };
};

for (const t of tiles) Object.assign(t, encodeTile(t));
const slotVerts = Math.max(...tiles.map((t) => t.vcount));
const slotTris = Math.max(...tiles.map((t) => t.tcount));

const HEADER = 96;
const SUBTREE_DEPTH = 3;
const ENTRY = 32;
const subtrees = new Map();
const subtreeOf = (t) => {
  const rootLevel = Math.floor(t.level / SUBTREE_DEPTH) * SUBTREE_DEPTH;
  const rootMorton = Math.floor(t.morton / 8 ** (t.level - rootLevel));
  return { key: levelBase(rootLevel) + rootMorton, local: levelBase(t.level - rootLevel) + (t.morton % 8 ** (t.level - rootLevel)) };
};
for (const t of tiles) {
  const { key, local } = subtreeOf(t);
  if (!subtrees.has(key)) subtrees.set(key, new Uint32Array(3));
  subtrees.get(key)[local >> 5] |= 1 << (local & 31);
}
const subtreeKeys = [...subtrees.keys()].sort((a, b) => a - b);
const availBytes = subtreeKeys.length * 16;
const tableOffset = HEADER + availBytes;
const front = tableOffset + tiles.length * ENTRY;

const coarse = [];
let budget = CHUNK - front;
const byLevel = [...tiles].sort((a, b) => a.level - b.level || a.morton - b.morton);
for (const t of byLevel) {
  if (t.level <= 3 && t.data.length <= budget) {
    coarse.push(t);
    budget -= t.data.length;
  }
}
const coarseSet = new Set(coarse);
const maxLevelOfTree = levelCount - 1;
const rest = tiles.filter((t) => !coarseSet.has(t));
const dfsKey = (t) => t.morton * 8 ** (maxLevelOfTree - t.level);
const anchorLevel = Math.min(2, maxLevelOfTree);
const anchor = (t) => (t.level >= anchorLevel ? Math.floor(t.morton / 8 ** (t.level - anchorLevel)) : -1);
rest.sort((a, b) => anchor(a) - anchor(b) || dfsKey(a) - dfsKey(b) || a.level - b.level);

let cursor = front;
const place = (t) => {
  if (t.data.length > CHUNK) throw new Error('tile larger than a chunk');
  const room = CHUNK - (cursor % CHUNK);
  if (t.data.length > room) cursor += room;
  t.offset = cursor;
  cursor += t.data.length;
};
for (const t of coarse) place(t);
const frontEnd = cursor;
if (frontEnd > CHUNK) throw new Error('first block overflow');
cursor = CHUNK;
for (const t of rest) place(t);
const fileSize = Math.ceil(cursor / CHUNK) * CHUNK > cursor ? cursor : cursor;

const file = new Uint8Array(fileSize);
const fv = new DataView(file.buffer);
file.set(new TextEncoder().encode('TSGEO001'), 0);
fv.setUint32(8, 1, true);
fv.setUint32(12, CHUNK, true);
fv.setUint32(16, levelCount, true);
fv.setUint32(20, tiles.length, true);
fv.setUint32(24, HEADER, true);
fv.setUint32(28, tableOffset, true);
fv.setUint32(32, fileSize, true);
for (let k = 0; k < 3; k++) {
  fv.setFloat32(36 + k * 4, minF[k], true);
  fv.setFloat32(48 + k * 4, step[k], true);
}
fv.setFloat32(60, side, true);
fv.setUint32(64, fullTris, true);
fv.setUint32(68, vertexCount, true);
fv.setUint32(72, slotVerts, true);
fv.setUint32(76, slotTris, true);
fv.setUint32(80, subtreeKeys.length, true);
fv.setUint32(84, SUBTREE_DEPTH, true);
subtreeKeys.forEach((key, i) => {
  fv.setUint32(HEADER + i * 16, key, true);
  subtrees.get(key).forEach((w, k) => fv.setUint32(HEADER + i * 16 + 4 + k * 4, w, true));
});
tiles.forEach((t, i) => {
  const e = tableOffset + i * ENTRY;
  fv.setUint32(e, t.offset, true);
  fv.setUint32(e + 4, t.data.length, true);
  fv.setFloat32(e + 8, t.error, true);
  fv.setUint32(e + 12, t.vcount | (t.tcount << 16), true);
  for (let k = 0; k < 3; k++) {
    fv.setUint16(e + 16 + k * 2, t.lo[k], true);
    fv.setUint16(e + 22 + k * 2, t.hi[k], true);
  }
  fv.setUint32(e + 28, t.vbytes, true);
  file.set(t.data, t.offset);
});

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const chunks = Math.ceil(fileSize / CHUNK);
for (let c = 0; c < chunks; c++) writeFileSync(join(outDir, `c${c}.bin`), file.subarray(c * CHUNK, Math.min(fileSize, (c + 1) * CHUNK)));

const perLevel = [];
for (let l = 0; l < levelCount; l++) {
  const at = tiles.filter((t) => t.level === l);
  perLevel.push({
    level: l,
    tiles: at.length,
    tris: at.reduce((n, t) => n + t.tcount, 0),
    maxTris: Math.max(...at.map((t) => t.tcount)),
    bytes: at.reduce((n, t) => n + t.data.length, 0),
    errorMin: Math.min(...at.map((t) => t.error)),
    errorMax: Math.max(...at.map((t) => t.error)),
    achieved: at.filter((t) => t.fromTris).length ? at.filter((t) => t.fromTris).reduce((n, t) => n + t.tcount, 0) / at.filter((t) => t.fromTris).reduce((n, t) => n + t.fromTris, 0) : null,
  });
}
const summary = {
  options: { leaf: LEAF, chunk: CHUNK, lock, ratio },
  subtrees: subtreeKeys.length,
  frontMatterBytes: front,
  sourceTriangles: rawIndices.length / 3,
  fullTriangles: fullTris,
  vertices: vertexCount,
  tiles: tiles.length,
  leaves: tiles.filter((t) => t.leaf).length,
  chunks,
  fileBytes: fileSize,
  firstBlockUsedBytes: frontEnd,
  firstBlockTiles: coarse.length,
  tileBytesTotal: tiles.reduce((n, t) => n + t.data.length, 0),
  rawTileBytesTotal: tiles.reduce((n, t) => n + t.rawBytes, 0),
  leafBytes: tiles.filter((t) => t.leaf).reduce((n, t) => n + t.data.length, 0),
  slotVerts,
  slotTris,
  perLevel,
  watertight: { fullMeshOpenEdges: fullBoundary, randomCutOpenEdges: randomCutBoundary },
};
writeFileSync(join(outDir, 'build.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
