import { array } from 'typeshade/runtime';
import pathModule from './src/pathtrace.shade.ts';
import { atmosphereFor, opticsFor } from './physics.ts';
import { GRID } from './scene.ts';
import { Pacer, pacerOptions } from './pacer.ts';
import { WaveRunner, type WaveStats } from './wave.ts';
import { census, hardStop, setPhase } from './census.ts';
import { refDefaults, surfaceBound, b64, hex, type Ctx } from './ptcommon.ts';
import { dummyMap, loadCachedState } from './cacheworld.ts';

const RESCALE = [0.8796, 0.9707, 0.9779];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const pageStart = performance.now();

export async function errorMap(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = num('w', 384), H = num('h', 216), spp = num('spp', 1);
  const tag = params.get('tag') ?? 'scene';
  const options = pacerOptions(num);
  const rest = () => new Promise<void>((r) => setTimeout(r, 20));
  const cam: any = { azimuth: num('az', 2.5), elevation: num('el', 0), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0), fov: num('fov', 0.9) };
  const st: any = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', 4), chlorophyll: num('chl', 0.2), debug: 0, skip: num('skip', 0), sediment: num('sed', 0), surfSediment: num('ssed', 0) };
  let device: any, sim: any, scene: any, terrain: any, ocean: any, time: number, map: any;
  if (params.has('cache')) {
    ({ device, sim, scene, terrain, ocean, time, map } = await loadCachedState(ctx, W, H, 'rgba32float', st, { map: num('usemap', 0) === 1, open: 0 }));
  } else {
    ({ device, sim, scene, terrain } = await (ctx as any).setup(false, W, H, 'rgba32float'));
    ocean = ctx.settingsFromQuery();
    const DT = num('dt', 0.25);
    time = await ctx.warmUp(sim, ocean, num('t', 10), DT, async (t: number) => { await scene.surfStep(ocean, t, DT, { disp: sim.disp, slope: sim.slope }); await rest(); });
    await scene.wetInit(ocean);
    for (let t = Math.max(0, time - 12); t < time; t += DT) { await scene.wetStep(ocean, t + DT, DT); await rest(); }
    map = dummyMap(device);
  }
  if (params.has('beach')) {
    const b = await ctx.findBeach(terrain, ocean.windAngle);
    out.beach = b;
    const off = num('off', 0), along = num('along', 0);
    cam.tx = b.at[0] + b.sea[0] * off - b.sea[1] * along;
    cam.tz = b.at[1] + b.sea[1] * off + b.sea[0] * along;
    cam.azimuth = Math.atan2(b.sea[0], b.sea[1]) + num('az', 0);
  }
  await scene.lightFor(st);
  const V = scene.view(cam, st, ocean, time, 0);
  const O = opticsFor(st.chlorophyll, ocean, st.sediment);
  const A = atmosphereFor(scene.sunOf(st));
  const path = device.load(pathModule);
  const auxProbe = await path.compute('auxProbe');
  const shared = { V, A, O, skyTex: scene.skyTex, skySmp: scene.skySmp, terrainTex: terrain.texture, clampSmp: scene.clampSmp, smp: scene.smp, M: scene.M, disp: sim.disp, slope: sim.slope, ...map };
  const base = refDefaults(W, H, V);
  const R0 = {
    ...base, useMap: num('usemap', 0), spp, maxOrders: num('orders', 48), flat: 0, open: 0, bed: 1, wet: 1, rule: num('rule', 0), aerialOn: 1,
    coneAngle: num('cone', 0.25), coneMix: num('conemix', 0.5), bound: surfaceBound(V, false), bedScale: 1, bedDepth: 5, bedColor: [0.5, 0.5, 0.5], extra: num('cap', 300), sunWiden: num('sunwiden', 1), only: num('only', 0), rough: num('rough', 0), sunWidenR: num('sunwidenr', 1),
  };
  const files: Record<string, string> = {};
  const n = W * H;
  const part = params.get('part') ?? 'ref';
  const stats: Record<string, unknown> = {};
  const t0 = performance.now();
  const pacer = new Pacer(W, H, { ...options, maxSeconds: options.maxSeconds / 2 });
  const pacer2 = new Pacer(W, H, { ...options, maxSeconds: options.maxSeconds / 2 });
  const pacers = [pacer, pacer2];
  const gpu = (fr: { submit(): Promise<unknown> }) => pacer.submitTimed(fr);
  if (part === 'rough') {
    const probe = await path.compute('roughProbe');
    const cases = [[0, 0], [60, 0], [80, 40], [88, 90]].map(([angle, azimuth]) => { const a = (angle! * Math.PI) / 180, b = (azimuth! * Math.PI) / 180; return [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]; });
    const groups = 64, passes = num('passes', 16), results: { moments: number[]; lambda: number }[] = [];
    setPhase('warm');
    const bind = (direction: number[], frame: number, spp: number, buf: unknown) => ({ V, O, R: { ...R0, seed: 1, frame, spp, direction }, probeOut: buf });
    const warm = device.frame();
    warm.dispatch(probe, bind(cases[0]!, 0, 1, array(groups * 64 * 2 * 4, 'f32')) as never, [1, 1, 1]);
    await warm.submit();
    setPhase('probe');
    for (const direction of cases) {
      const buf = array(groups * 64 * 2 * 4, 'f32');
      for (let f = 0; f < passes; f++) {
        const fr = device.frame();
        fr.dispatch(probe, bind(direction, f + 1, num('probespp', 32), buf) as never, [groups, 1, 1]);
        await pacer.submitTimed(fr);
      }
      const d = Float32Array.from(await buf.read());
      const m = [0, 0, 0, 0];
      let lambda = 0, count = 0;
      for (let t = 0; t < groups * 64; t++) { for (let i = 0; i < 4; i++) m[i]! += d[t * 8 + i]!; lambda += d[t * 8 + 4]!; count += d[t * 8 + 5]!; }
      results.push({ moments: m.map((x) => x / count), lambda: lambda / count });
    }
    const share = O.upwindShare;
    files[`${tag}.json`] = btoa(JSON.stringify({ variance: [O.subgridSlope * share, O.subgridSlope * (1 - share)], resolved: undefined, cases: results }));
  } else if (part === 'ref') {
    const auxBuf = array(n * 2 * 4, 'f32');
    setPhase('warm');
    const auxWarm = device.frame();
    auxWarm.dispatch(auxProbe, { V, O, R: { ...R0, seed: 1, frame: 0, tile: [0, 0] }, disp: sim.disp, slope: sim.slope, smp: scene.smp, terrainTex: terrain.texture, clampSmp: scene.clampSmp, ...map, aux: auxBuf } as never, [1, 1, 1]);
    await auxWarm.submit();
    setPhase('aux');
    const auxPacer = new Pacer(W, H, { ...options, maxSeconds: options.maxSeconds, tile: Math.min(options.tile, 32) });
    pacers.push(auxPacer);
    await auxPacer.pass((tile) => {
      const fr = device.frame();
      fr.dispatch(auxProbe, { V, O, R: { ...R0, seed: 1, frame: 0, tile: [tile.x, tile.y] }, disp: sim.disp, slope: sim.slope, smp: scene.smp, terrainTex: terrain.texture, clampSmp: scene.clampSmp, ...map, aux: auxBuf } as never, [tile.groupsX, tile.groupsY, 1]);
      return fr;
    });
    files[`raw/${tag}-aux.f32`] = b64(Float32Array.from(await auxBuf.read()));
    setPhase('setup');
    await hardStop('aux');
    const seeds = [num('seed', 1), num('seed', 1) + 7919].slice(0, num('seeds', 2));
    const accs = seeds.map(() => array(n * 13 * 4, 'f32'));
    const advance = await path.compute('advancePixels');
    const tally = await path.compute('tally');
    const waves: WaveStats[] = [];
    for (let k = 0; k < seeds.length; k++) {
      const runner = new WaveRunner(device, { advance, tally }, n, options);
      const w = await runner.run(shared, { ...R0, seed: seeds[k]!, frame: 0, phaseMode: num('phase', 1) }, { accum: accs[k]! }, spp, options.maxSeconds / seeds.length);
      waves.push(w);
      console.log(`seed ${k}: ${JSON.stringify({ ...w, firstMs: w.firstMs.map((v) => +v.toFixed(1)) })} ${((performance.now() - pageStart) / 1000).toFixed(0)} s`);
      await hardStop(`seed ${k}`);
      if (w.aborted) break;
    }
    stats.waves = waves;
    const done = waves.map((w) => w.samplesMin);
    const lostMean = new Float32Array(n * 2);
    let sppDone = 0;
    setPhase('read');
    for (let k = 0; k < seeds.length; k++) {
      const a = Float32Array.from(await accs[k]!.read());
      const img = new Float32Array(n * 3);
      const imgFree = new Float32Array(n * 3);
      const imgDisc = new Float32Array(n * 3);
      let count = 0;
      for (let i = 0; i < n; i++) {
        const m = Math.max(a[i * 52 + 3]!, 1);
        count += a[i * 52 + 3]!;
        for (let c = 0; c < 3; c++) { img[i * 3 + c] = a[i * 52 + c]! / m; imgFree[i * 3 + c] = (a[i * 52 + c]! - a[i * 52 + 44 + c]!) / m; imgDisc[i * 3 + c] = (a[i * 52 + c]! - a[i * 52 + 44 + c]! - a[i * 52 + 48 + c]!) / m; }
        lostMean[i * 2] += a[i * 52 + 40]! / m / seeds.length;
        lostMean[i * 2 + 1] += a[i * 52 + 41]! / m / seeds.length;
      }
      sppDone = count / n;
      files[`raw/${tag}-ref${k === 0 ? 'A' : 'B'}.f32`] = b64(img);
      files[`raw/${tag}-ref${k === 0 ? 'A' : 'B'}-gf.f32`] = b64(imgFree);
      files[`raw/${tag}-ref${k === 0 ? 'A' : 'B'}-df.f32`] = b64(imgDisc);
      stats[`hash${k}`] = await hex(new Uint8Array(img.buffer));
    }
    files[`raw/${tag}-lost.f32`] = b64(lostMean);
    Object.assign(stats, { seeds, minSamplesPerPixel: done, sppTarget: spp, sppPerSeed: sppDone });
  } else {
    const fine: [number, number] = [num('fgx', 768), num('fgy', 432)];
    const grid0: [number, number] = [GRID[0], GRID[1]];
    const variants: [string, number, any, [number, number]][] = [['p0', 20, O, grid0], ['p1', 21, O, grid0], ['p2', 22, O, grid0], ['n0', 23, O, grid0], ['v0', 28, O, grid0], ['pr', 20, { ...O, backscatter: O.backscatter.map((v: number, c: number) => v * RESCALE[c]!) }, grid0], ['pg', 20, O, fine], ['cr', 24, O, grid0], ['cw', 25, O, grid0], ['wv', 26, O, grid0], ['xp', 27, O, grid0]];
    const keepParams = params.get('variants') ?? 'p0,p1,p2,n0,v0';
    setPhase('present');
    for (const [name, debug, optics, grid] of variants) {
      if (!keepParams.split(',').includes(name)) continue;
      GRID[0] = grid[0]; GRID[1] = grid[1];
      const f = await scene.frameParts(cam, { ...st, debug }, ocean, time, { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture }, {}, optics);
      await gpu(f);
      const px = Float32Array.from(await scene.readColorFloats());
      const img = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) img[i * 3 + c] = px[i * 4 + c]!;
      files[`raw/${tag}-${name}.f32`] = b64(img);
    }
    GRID[0] = grid0[0]; GRID[1] = grid0[1];
    stats.grid = grid0.join('x');
  }
  out.refMs = performance.now() - t0;
  stats.census = await census();
  console.log(`census: ${JSON.stringify(stats.census)}`);
  await hardStop('end of run');
  const ai = (device.native as any).adapterInfo;
  const total = (performance.now() - pageStart) / 1000;
  Object.assign(stats, {
    part, W, H, time, cam, st, camera: V.camera, sunDir: V.sunDir, exposure: V.exposure, hasSeeds: part === 'ref',
    O, hs: V.hs, adapter: ai ? `${ai.vendor} / ${ai.architecture} / ${ai.description}` : 'n/a', userAgent: navigator.userAgent,
    cap: R0.extra, sunWiden: R0.sunWiden, sunWidenR: R0.sunWidenR, rough: R0.rough, cone: R0.coneAngle, coneMix: R0.coneMix, rule: R0.rule, wind: ocean.wind, windAngle: ocean.windAngle, rescale: RESCALE, params: Object.fromEntries(params.entries()),
    limits: { budgetMs: options.budgetMs, duty: options.duty, maxSeconds: options.maxSeconds, tile: options.tile, pageSeconds: total, pacers: pacers.map((p) => p.stats()) },
  });
  out.stats = stats;
  const text = JSON.stringify({ stats });
  files[`raw/${tag}-${part}-stats.json`] = btoa(text);
  out.files = files;
  const worst = Math.max(...pacers.map((p) => p.stats().maxMs));
  out.summary = `errormap ${tag} ${part}: ${W}x${H}, spp per seed ${(stats as any).sppPerSeed ?? 'n/a'}, page ${total.toFixed(1)} s, max submit ${worst.toFixed(1)} ms, tile ${pacers[0]!.stats().finalTile.join('x')}`;
  console.log(out.summary);
  out.done = true;
}
