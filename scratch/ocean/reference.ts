import { array } from 'typeshade/runtime';
import { Pacer, pacerOptions } from './pacer.ts';
import { buildWorld, refDefaults, surfaceBound, tonemap, hex, b64, type Ctx } from './ptcommon.ts';

export async function reference(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = num('w', 480), H = num('h', 270), frames = num('frames', 8), spp = num('spp', 1);
  const cam: any = { azimuth: num('az', 2.5), elevation: num('el', 0.08), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0), fov: num('fov', 0.9) };
  const st = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', 4), chlorophyll: num('chl', 0.2) };
  const probeWorld = await buildWorld(ctx, W, H, st, cam);
  if (params.has('beach')) {
    const b = await ctx.findBeach(probeWorld.terrain, probeWorld.ocean.windAngle);
    out.beach = b;
    const off = num('off', 0), along = num('along', 0);
    cam.tx = b.at[0] + b.sea[0] * off - b.sea[1] * along;
    cam.tz = b.at[1] + b.sea[1] * off + b.sea[0] * along;
    cam.azimuth = Math.atan2(b.sea[0], b.sea[1]) + num('az', 0);
  }
  const w = probeWorld;
  const V = w.view(cam);
  const shared = { ...w.shared, V };
  const base = refDefaults(W, H, V);
  const open = params.get('open') === '1';
  const R0 = {
    ...base, useMap: num('usemap', 0), spp, maxOrders: num('orders', 48), flat: num('flat', 0), open: open ? 1 : 0, bed: num('bed', 1), wet: num('wet', 1), rule: num('rule', 0),
    sunScale: num('sunscale', 1), skyScale: num('skyscale', 1), aerialOn: num('aerial', 1), coneAngle: num('cone', 0.25), coneMix: num('conemix', 0.5),
    bound: surfaceBound(V, open) + num('boundpad', 0), bedScale: num('bedscale', 1), bedDepth: num('beddepth', 5), bedColor: [0.5, 0.5, 0.5],
  };
  const runs = params.get('twin') === '1' ? [num('seed', 1), num('seed', 1) + 7919] : [num('seed', 1)];
  const accs: Float32Array[] = [];
  const t0 = performance.now();
  const options = pacerOptions(num);
  const pacers: Pacer[] = [];
  let framesDone = 0;
  for (const seed of runs) {
    const pacer = new Pacer(W, H, { ...options, maxSeconds: options.maxSeconds / runs.length });
    pacers.push(pacer);
    const acc = array(W * H * 11 * 4, 'f32');
    framesDone = 0;
    for (let f = 0; f < frames; f++) {
      const complete = await pacer.pass((tile) => {
        const fr = w.device.frame();
        fr.dispatch(w.entries.reference, { ...shared, R: { ...R0, seed, frame: f, tile: [tile.x, tile.y] }, accum: acc } as never, [tile.groupsX, tile.groupsY, 1]);
        return fr;
      });
      if (!complete) break;
      framesDone = f + 1;
      if (f % 4 === 3) console.log(`seed ${seed} frame ${f + 1}/${frames}`);
    }
    accs.push(Float32Array.from(await acc.read()));
  }
  out.pacer = pacers.map((p) => p.stats());
  console.log(`pacer: ${JSON.stringify(out.pacer)}`);
  out.renderMs = performance.now() - t0;
  const n = W * H, total = spp * framesDone;
  const images = accs.map((a) => {
    const img = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) img[i * 3 + c] = a[i * 44 + c]! / a[i * 44 + 3]!;
    return img;
  });
  const mean = (img: Float32Array) => [0, 1, 2].map((c) => { let s = 0; for (let i = 0; i < n; i++) s += img[i * 3 + c]!; return s / n; });
  const stats: Record<string, unknown> = { W, H, spp: total, frames, framesDone, pacer: out.pacer, seeds: runs, mean: images.map(mean), nan: images.map((img) => img.reduce((k, v) => k + (Number.isFinite(v) ? 0 : 1), 0)) };
  const a = accs[0]!;
  const orderMean = Array.from({ length: 8 }, (_, k) => [0, 1, 2].map((c) => { let s = 0; for (let i = 0; i < n; i++) s += a[i * 44 + (2 + k) * 4 + c]! / (a[i * 44 + 3]!); return s / n; }));
  const lastOrder = [0, 1, 2].map((c) => { let s = 0; for (let i = 0; i < n; i++) s += a[i * 44 + 4 + c]! / a[i * 44 + 3]!; return s / n; });
  let cut = 0, lost = 0, stuck = 0;
  for (let i = 0; i < n; i++) { cut += a[i * 44 + 7]! / a[i * 44 + 3]!; lost += a[i * 44 + 40]! / a[i * 44 + 3]!; stuck += a[i * 44 + 41]! / a[i * 44 + 3]!; }
  stats.orderMean = orderMean; stats.lastOrderMeanAtCap = lastOrder; stats.maxOrders = R0.maxOrders;
  stats.cutMeanBeta = cut / n; stats.lostPerSample = lost / n; stats.stuckPerSample = stuck / n;
  if (images.length === 2) {
    const A = images[0]!, B = images[1]!;
    const mA = mean(A), mB = mean(B);
    let d2 = 0, m2 = 0;
    for (let i = 0; i < n * 3; i++) { d2 += (A[i]! - B[i]!) ** 2; m2 += ((A[i]! + B[i]!) / 2) ** 2; }
    const blk = num('block', 8);
    let bd = 0, bm = 0;
    for (let by = 0; by + blk <= H; by += blk) for (let bx = 0; bx + blk <= W; bx += blk) for (let c = 0; c < 3; c++) {
      let sa = 0, sb = 0;
      for (let y = 0; y < blk; y++) for (let x = 0; x < blk; x++) { const i = ((by + y) * W + bx + x) * 3 + c; sa += A[i]!; sb += B[i]!; }
      bd += (sa - sb) ** 2; bm += ((sa + sb) / 2) ** 2;
    }
    stats.twinBlocks = { block: blk, rmsRelDiff: Math.sqrt(bd / bm) };
    stats.twin = { meanA: mA, meanB: mB, meanDiffRel: mA.map((v, c) => (v - mB[c]!) / ((v + mB[c]!) / 2)), rmsRelDiff: Math.sqrt(d2 / m2), sppEach: total };
  }
  stats.hash = await hex(new Uint8Array(images[0]!.buffer));
  out.stats = stats;
  const c = document.getElementById('p') as HTMLCanvasElement;
  c.width = W; c.height = H;
  const data = new Uint8ClampedArray(n * 4);
  const img = images[0]!;
  for (let i = 0; i < n; i++) {
    const t = tonemap([img[i * 3]!, img[i * 3 + 1]!, img[i * 3 + 2]!], st.exposure, w.O.white);
    data.set([t[0]! * 255, t[1]! * 255, t[2]! * 255, 255], i * 4);
  }
  c.getContext('2d')!.putImageData(new ImageData(data, W, H), 0, 0);
  out.png = c.toDataURL('image/png');
  const tag = params.get('tag') ?? 'reference';
  out.files = { [`${tag}.f32`]: b64(img) };
  out.report = [`reference ${tag}: ${W}x${H}, ${total} spp, seeds ${runs.join(',')}`, JSON.stringify(stats)];
  out.done = true;
}
