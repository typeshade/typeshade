import { type Pose, type Vec3, makeFrame, pathPose } from './camera';
import { selectCut } from './cut';
import type { Tile } from './format';

const BG = [255, 0, 255];

const isBg = (p: Uint8Array, i: number) => p[i * 4] === BG[0] && p[i * 4 + 1] === BG[1] && p[i * 4 + 2] === BG[2];

function compare(ref: Uint8Array, lod: Uint8Array, W: number, H: number, radius: number) {
  const n = W * H;
  let crack = 0;
  let shrink = 0;
  let grow = 0;
  let interior = 0;
  let foreground = 0;
  const fg = new Uint8Array(n);
  for (let i = 0; i < n; i++) fg[i] = isBg(ref, i) ? 0 : 1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const lodBg = isBg(lod, i);
      if (fg[i]) {
        foreground++;
        let inner = x >= radius && y >= radius && x < W - radius && y < H - radius;
        for (let dy = -radius; inner && dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) if (!fg[(y + dy) * W + x + dx]) { inner = false; break; }
        if (inner) interior++;
        if (lodBg) (inner ? crack++ : shrink++);
      } else if (!lodBg) grow++;
    }
  return { foreground, interior, crack, shrink, grow };
}

export async function runStills(b: any, config: any) {
  const { set, pool, renderer, loader, device } = b;
  const protectedTiles = new Set<number>();
  const needChunks = new Set<number>(set.tiles.map((t: Tile) => t.chunk));
  for (const c of needChunks) {
    if (loader.chunks.has(c)) continue;
    const r = await fetch(`${config.data}/c${c}.bin`, { cache: 'no-store' });
    loader.chunks.set(c, new Uint8Array(await r.arrayBuffer()));
  }
  for (const t of set.tiles) pool.upload(t, loader.slice.bind(loader), 0, protectedTiles);
  const root = set.root;
  const focus: Vec3 = [(root.lo[0] + root.hi[0]) / 2, (root.lo[1] + root.hi[1]) / 2 - 0.3, (root.lo[2] + root.hi[2]) / 2];
  const us = Array.from({ length: 12 }, (_, i) => (i + 0.5) / 12);
  const shots: string[] = [];
  const rows: any[] = [];
  const bgra = renderer.format === 'bgra8unorm';
  const encode = (source: Uint8Array) => {
    const pixels = source.slice();
    if (bgra) for (let i = 0; i < pixels.length; i += 4) [pixels[i], pixels[i + 2]] = [pixels[i + 2], pixels[i]];
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), 640, 360), 0, 0);
    return c.toDataURL('image/png');
  };
  const render = async (pose: Pose, thr: number, bg: [number, number, number, number], tint: number) => {
    const frame = makeFrame(pose, 640, 360);
    const cut = selectCut(root, frame, thr, pool.resident);
    renderer.draw(
      renderer.offscreen.createView(),
      frame,
      cut.draw.map((t: Tile) => ({ firstIndex: pool.slotFirstIndex(t), triangles: t.tcount, level: t.level })),
      bg,
      tint,
    );
    return { pixels: await renderer.readback(), tris: cut.draw.reduce((n: number, t: Tile) => n + t.tcount, 0), tiles: cut.draw.length };
  };
  for (const [i, u] of us.entries()) {
    const pose = pathPose(u, focus);
    const ref = await render(pose, 0, [1, 0, 1, 1], 0);
    for (const thr of config.thrs) {
      const lod = await render(pose, thr, [1, 0, 1, 1], 0);
      const m = compare(ref.pixels, lod.pixels, 640, 360, 3);
      rows.push({ pose: i, u, thr, refTris: ref.tris, lodTris: lod.tris, lodTiles: lod.tiles, ...m });
      if (thr === 2 && (i === 3 || i === 5 || i === 9)) {
        shots.push(encode(ref.pixels));
        shots.push(encode(lod.pixels));
        const tinted = await render(pose, thr, [0.1, 0.1, 0.1, 1], 1);
        shots.push(encode(tinted.pixels));
      }
    }
  }
  await device.queue.onSubmittedWorkDone();
  (window as any).geoShots = shots;
  return { config, rows, fullTris: set.fullTris, evictions: pool.evictions };
}
