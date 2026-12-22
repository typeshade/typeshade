import { entryOverrides } from './entry-overrides.ts';
import { checkInstanceCapabilities } from './device-capabilities.ts';
import { scatterExtremes } from './scatter-extremes.ts';
// The browser half of the journey: ordinary TypeScript that calls compute entries, with plain
// typed arrays and then with arrays resident on the device, one of them over a workgroup count an
// earlier entry wrote (change 0075), and draws fragment entries through the import, with no WebGPU
// or WebGL code of its own. The page runs `run()` and `draws()`.
import { blockSum, markGroups, planGroups, report, scale } from './kernels.shade.ts';
import { axpy, dscale, dstats, dsum } from './doubles.shade.ts';
import { deep } from './deep.shade.ts';
import { unbound } from './empty-bindings.shade.ts';
import { guarded } from './empty-bindings-guard.shade.ts';
import { observeDrawShaders } from './draw-shader-observer.ts';
import { pureAliasDraws } from './pure-alias.ts';
import { fillRamp, plasma, ramped, tiled } from './draw.shade.ts';
import { buildInfo, configure, createDevice, array } from 'typeshade/runtime';
import 'typeshade/fuse';
import {
  countMod,
  drift,
  histogram,
  inside,
  LayoutItem,
  layoutRead,
  layoutMap,
  layoutTotal,
  invertImage,
  methodFill,
  methodSearch,
  methodStats,
  fuseMark,
  fuseScale,
  odds,
  pairSearch,
  pairTwice,
  repeatedRuns,
  byNRuns,
  pushAbove,
  pushPairs,
  render,
  renderKept,
  renderMade,
  scaleMade,
  shadeMade,
  driftMade,
  shareMade,
  renderPushed,
  scaleNonNegative,
  stamp,
  stats,
  tally,
} from './loops.shade.ts';
import { evens } from './growing.shade.ts';
import { OnePole, run as runFilters } from './filters.shade.ts';
// Copied in by the journey from journeys/particles and journeys/plasma.
import { step } from './particles.shade.ts';
import { fs } from './plasma.shade.ts';

export async function run(): Promise<Record<string, number[]>> {
  await checkRuntimeInfo();
  await checkInstanceCapabilities();
  const xs = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i * 0.37) * 4);
  const ys = new Float32Array(256);
  await scale({ k: 2.5, xs, ys }, 4); // ys is filled in place
  const sums = new Float32Array(4);
  await blockSum({ xs, sums, scratch: new Float32Array(256) }, 4); // a barrier: WebGL2 runs it as a pass program (Rule 8.24)
  // Buffer bindings (Rule 11.8): the map's output stays on the device and is the block sum's
  // input, the two calls only queue, and each handle is read back once.
  const devYs = array(new Float32Array(256));
  const devSums = array(new Float32Array(4));
  scale({ k: 2.5, xs, ys: devYs }, 4);
  blockSum({ xs: devYs, sums: devSums, scratch: array(new Float32Array(256)) }, 4);
  // Emulated doubles (change 0013's f64 split): `Float64Array`s in and out, and a result an
  // `f32` would round at the seventh digit.
  const dxs = Float64Array.from({ length: 256 }, (_, i) => 1 + i * 1e-9);
  const dys = new Float64Array(256);
  const dps = new Float64Array(256 * 3);
  await axpy({ affine: { k: 3, shift: [0.25, 1e-10] }, xs: dxs, ys: dys, ps: dps }, 4);
  // The integer flavor of the emulated double (change 0073): the same entry and a kernel function
  // under `configure({ fp64Flavor: 'integer' })`, WebGPU required so the CPU tier's doubles cannot
  // pass for it, and a chain of two kernel functions fused on a device of that flavor. Tint
  // compiles the integer text, which declares no `_fp64` guard, and each number is held to a
  // double's reference as the float flavor's are.
  const iys = new Float64Array(256);
  const ips = new Float64Array(256 * 3);
  const ivs = Float64Array.from(dxs);
  configure({ prefer: ['webgpu'], fp64Flavor: 'integer' });
  let istats: Iterable<number>;
  try {
    await axpy({ affine: { k: 3, shift: [0.25, 1e-10] }, xs: dxs, ys: iys, ps: ips }, 4);
    istats = await dstats(ivs, 3);
  } finally {
    configure({});
  }
  const dev = await createDevice({ prefer: ['webgpu'], fp64Flavor: 'integer' });
  const src = dev.array(Float64Array.from(dxs));
  const tripled = dev.array(new Float64Array(256));
  let fusedSum: Promise<number> | undefined;
  const plan = await dev.fuse(() => {
    dscale(tripled, src, 3);
    // Inside today's fuse() a call that returns a value returns its promise; the host view types
    // the call outside fuse(), a Buffer (change 0138, Amendment A10, slice 1; slice 5 joins them).
    fusedSum = dsum(tripled) as unknown as Promise<number>;
  });
  const doubleIntegerFused = [
    await fusedSum!,
    plan.dispatches,
    plan.groups.length,
    plan.groups[0]?.fused === true ? 1 : 0,
    dev.fp64Flavor === 'integer' ? 1 : 0,
  ];
  await dev.dispose();
  // An indirect workgroup count (change 0075): the first entry writes the second call's count
  // into a Buffer, and the second call dispatches it with no read between. WebGPU is required
  // for the first run, and the same chain runs again on the CPU tier, which the journey holds it
  // to.
  const onTier = async (tier: 'webgpu' | 'cpu'): Promise<number[]> => {
    const owner = await createDevice({ prefer: [tier] });
    try {
      const counts = owner.array(new Uint32Array(6));
      const marks = owner.array(new Uint32Array(64));
      planGroups({ groups: 5, counts }, 1);
      markGroups({ marks }, { indirect: counts, offset: 3 });
      return [...(await marks.read()), ...(await counts.read())];
    } finally {
      await owner.dispose();
    }
  };
  const indirectWebgpu = await onTier('webgpu');
  const indirectCpu = await onTier('cpu');
  // A kernel function that stores into a texture (change 0077): a 4x3 image in, a device's
  // storage texture out. An ordinary call infers the texture's owner (change 0085).
  const texDev = await createDevice({ prefer: ['webgpu'] });
  const img = new ImageData(4, 3);
  for (let j = 0; j < img.data.length; j++) img.data[j] = (j * 37 + 11) % 256;
  const dst = texDev.texture({ size: [4, 3], format: 'rgba8unorm', storage: true });
  await invertImage(img, dst, 4, 3);
  const invertedTexture = [...(await dst.read())];
  const otherDev = await createDevice({ prefer: ['cpu'] });
  const textureForeign = await otherDev
    .fuse(() => {
      void invertImage(img, dst, 4, 3);
    })
    .then(
      () => [0],
      (e: unknown) => [String(e).includes('A call takes resources from one owner') ? 1 : 0],
    );
  await otherDev.dispose();
  await texDev.dispose();
  // The same call on the CPU tier (change 0077, Rule 11.7): the image read from its ImageData, the
  // texture in the CPU tier's memory, each byte the WebGPU run's.
  const cpuDev = await createDevice({ prefer: ['cpu'] });
  const cpuDst = cpuDev.texture({ size: [4, 3], format: 'rgba8unorm', storage: true });
  await invertImage(img, cpuDst, 4, 3);
  const invertedTextureCpu = [...(await cpuDst.read())];
  await cpuDev.dispose();
  return {
    entryOverrides: await entryOverrides(),
    invertedTexture,
    invertedTextureCpu,
    textureForeign,
    indirectWebgpu,
    indirectCpu,
    ys: [...ys],
    sums: [...sums],
    doubleYs: [...dys],
    doublePs: [...dps],
    doubleIntegerYs: [...iys],
    doubleIntegerPs: [...ips],
    doubleIntegerStats: [...istats],
    doubleIntegerFused,
    residentYs: [...(await devYs.read())],
    residentSums: [...(await devSums.read())],
  };
}

/** Packed-artifact browser checks (change 0083): actual WebGPU and WebGL2 owners, including
 * wrapping the same native device and retaining immutable information after destruction. */
async function checkRuntimeInfo(): Promise<void> {
  const check = (value: boolean, message: string): void => {
    if (!value) throw new Error(`runtime info: ${message}`);
  };
  const dev = await createDevice({ prefer: ['webgpu'] });
  const gpu = dev.native as {
    readonly features: Iterable<string>;
    readonly limits: Readonly<Record<string, number>>;
    readonly adapterInfo?: { readonly vendor: string };
  };
  const owner = await createDevice({ device: gpu });
  const info = dev.info;
  check(JSON.stringify(info) === JSON.stringify(owner.info), 'wrapping changes device information');
  check(
    info.webgpu !== null && info.webgl === null && info.build === buildInfo,
    'WebGPU attribution',
  );
  check(
    JSON.stringify(info.webgpu!.features) === JSON.stringify([...gpu.features].sort()),
    'enabled features',
  );
  check(info.webgpu!.limits.maxBufferSize === gpu.limits.maxBufferSize, 'enabled limits');
  check(
    Object.isFrozen(info) &&
      Object.isFrozen(info.webgpu) &&
      Object.isFrozen(info.webgpu!.features) &&
      Object.isFrozen(info.webgpu!.limits),
    'mutable snapshot',
  );
  if (gpu.adapterInfo)
    check(info.webgpu!.vendor === (gpu.adapterInfo.vendor || null), 'actual-device identity');
  await owner.dispose();
  await dev.dispose();
  check(
    dev.info === info && owner.info.webgpu!.vendor === info.webgpu!.vendor,
    'snapshot after destruction',
  );
  const gl = document.createElement('canvas').getContext('webgl2');
  check(gl !== null, 'real WebGL2 context missing');
  const glDevice = await createDevice({ device: gl! });
  const glInfo = glDevice.info;
  check(
    glInfo.webgpu === null && glInfo.webgl!.renderer === gl!.getParameter(gl!.RENDERER),
    'actual-context identity',
  );
  await glDevice.dispose();
  gl!.getExtension('WEBGL_lose_context')?.loseContext();
  check(glDevice.info === glInfo, 'WebGL snapshot after context loss');
  const cpu = await createDevice({ prefer: ['cpu'] });
  check(cpu.info.webgpu === null && cpu.info.webgl === null, 'CPU identity');
  await cpu.dispose();
}

/** The size of each canvas `draws()` draws into. */
const SIZE = 32;

/** A canvas whose first context is `kind`, so a draw into it keeps that tier: a canvas keeps
 *  the first kind of context it hands out. With no kind, the draw picks, and WebGPU comes first. */
function canvas(kind?: 'webgl2' | '2d'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  if (kind === 'webgl2')
    c.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (kind === '2d') c.getContext('2d', { alpha: false });
  return c;
}

/** The canvas's pixels, RGBA, top row first. */
function pixels(c: HTMLCanvasElement): number[] {
  const copy = document.createElement('canvas');
  copy.width = SIZE;
  copy.height = SIZE;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(c, 0, 0);
  return [...ctx.getImageData(0, 0, SIZE, SIZE).data];
}

/** Draw the fragment entries on each tier and read each frame back, in the task that
 *  submitted it. */
export async function draws(): Promise<Record<string, number[] | string>> {
  const out = await emptyBindingsDraws();
  Object.assign(out, await pureAliasDraws());
  const wave = { time: 1.25, scale: 0.09 };
  for (const kind of [undefined, 'webgl2', '2d'] as const) {
    const c = canvas(kind);
    out[`plasma ${kind ?? 'webgpu'}`] = await plasma(c, { wave }).then(() => pixels(c));
  }
  // An 8x8 image, each texel its own colour, repeated with nearest filtering.
  const img = new ImageData(8, 8);
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) img.data.set([i * 32, j * 32, (i + j) * 16, 255], 4 * (j * 8 + i));
  const smp = { filter: 'nearest', address: 'repeat' } as const;
  for (const kind of [undefined, 'webgl2', '2d'] as const) {
    const c = canvas(kind);
    out[`tiled ${kind ?? 'webgpu'}`] = await tiled(c, { image: img, smp }).then(
      () => pixels(c),
      (e: unknown) => String(e),
    );
  }
  // A fragment entry that computes in `f64`, on each tier: its band moves by a thousandth of a
  // period per pixel at 12 345.678, which an `f32` cannot tell apart.
  for (const kind of [undefined, 'webgl2', '2d'] as const) {
    const c = canvas(kind);
    out[`deep ${kind ?? 'webgpu'}`] = await deep(c, { zoom: { cx: 12345.678, scale: 1e-6 } }).then(
      () => pixels(c),
      (e: unknown) => String(e),
    );
  }
  // A storage array a kernel function wrote on the device and the draw binds as it is (Rule
  // 11.8): the fill only queues, and the draw runs after it. The CPU tier reads the handle's copy.
  const ramp = array(new Float32Array(SIZE));
  fillRamp(ramp);
  for (const kind of [undefined, '2d'] as const) {
    const c = canvas(kind);
    out[`ramped ${kind ?? 'webgpu'}`] = await ramped(c, { ramp }).then(
      () => pixels(c),
      (e: unknown) => String(e),
    );
  }
  // Two native devices alternate on one canvas. The first fill only queues; the draw must
  // wait for it and recreate its device-specific pipeline when the owner changes (0085).
  const a = await createDevice({ prefer: ['webgpu'] });
  const b = await createDevice({ prefer: ['webgpu'] });
  try {
    const first = a.array(new Float32Array(SIZE));
    const second = b.array(new Float32Array(SIZE).fill(0.5));
    const c = canvas();
    fillRamp(first);
    out['owned ramped a'] = await ramped(c, { ramp: first }).then(() => pixels(c));
    out['owned ramped b'] = await ramped(c, { ramp: second }).then(() => pixels(c));
    out['owned ramped a again'] = await ramped(c, { ramp: first }).then(() => pixels(c));
    // A texture-only draw also waits behind the queued writer of its inferred owner.
    const image = a.texture({ size: [8, 8], format: 'rgba8unorm', storage: true });
    invertImage(img, image, 8, 8);
    const capture = canvas();
    out['owned tiled'] = await tiled(capture, { image, smp }).then(() => pixels(capture));
  } finally {
    await a.dispose();
    await b.dispose();
  }
  return out;
}

/** The packed host views must accept all three spellings. The canvas and strict tier policy
 *  prove where each frame ran; actual shader creation proves both guarded WGSL flavors. */
async function emptyBindingsDraws(): Promise<Record<string, number[] | string>> {
  const out: Record<string, number[] | string> = {};
  for (const [name, draw] of [
    ['unbound', unbound],
    ['guarded', guarded],
  ] as const) {
    const observed = name === 'guarded' ? observeDrawShaders(name) : undefined;
    const modes = [
      { tier: 'webgpu float', kind: undefined, flavor: 'float' },
      ...(name === 'guarded'
        ? ([{ tier: 'webgpu integer', kind: undefined, flavor: 'integer' }] as const)
        : []),
      { tier: 'webgl2', kind: 'webgl2', flavor: 'float' },
      { tier: 'cpu', kind: '2d', flavor: 'float' },
    ] as const;
    try {
      for (const { tier, kind, flavor } of modes) {
        observed?.select(flavor);
        configure({ prefer: [kind === '2d' ? 'cpu' : (kind ?? 'webgpu')], fp64Flavor: flavor });
        try {
          for (const form of ['object', 'omitted', 'undefined'] as const) {
            const c = canvas(kind);
            try {
              if (form === 'omitted') await draw(c);
              else if (form === 'undefined') await draw(c, undefined);
              else await draw(c, {});
              if (c.getContext(kind ?? 'webgpu') === null)
                throw new Error(`the draw did not run on ${tier}`);
              out[`${name} ${tier} ${form}`] = pixels(c);
            } catch (e) {
              out[`${name} ${tier} ${form}`] = String(e);
            }
          }
        } finally {
          configure({});
        }
      }
      observed?.verify();
      if (observed !== undefined) out['guarded flavors'] = [1];
    } catch (e) {
      out['guarded flavors'] = String(e);
    } finally {
      observed?.close();
    }
  }
  return out;
}

/** Call an entry that logs: in `vite dev` its four `console.log` calls print from WebGPU, in
 *  invocation order; in a production build they record nothing. */
export async function logged(): Promise<void> {
  await report({ xs: Float32Array.of(1.5, 2.5, 3.5, 4.5) }, 1);
}

/** The particles and plasma journeys' programs (`journeys/particles`, `journeys/plasma`), which
 *  the journey copies beside this file, run through the import: no packing, no layout, no WebGPU
 *  code. `input` is each journey's own starting data. */
export async function journeys(input: {
  sim: Parameters<typeof step>[1];
  particles: { pos: [number, number, number, number]; vel: [number, number, number, number] }[];
  frames: number;
  frame: Parameters<typeof fs>[1]['frame'];
}): Promise<{ particles: number[]; plasma: number[] }> {
  const { sim, frames, frame } = input;
  // An array of structs of no exported class is plain data (change 0138, Amendment A11, Q4): each
  // step is a call with plain data, which writes the particles back in place.
  const particles = input.particles.map((p) => ({ pos: [...p.pos], vel: [...p.vel] }));
  for (let f = 0; f < frames; f++) await step(particles as never, sim);
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const plasmaPixels = await fs(c, { frame }).then(() => {
    const copy = document.createElement('canvas');
    copy.width = 64;
    copy.height = 64;
    const ctx = copy.getContext('2d')!;
    ctx.drawImage(c, 0, 0);
    return [...ctx.getImageData(0, 0, 64, 64).data];
  });
  return { particles: particles.flatMap((p) => [...p.pos, ...p.vel]), plasma: plasmaPixels };
}

/** Call the kernel functions (change 0013): their loops run on WebGPU, one invocation per
 *  iteration, what they write comes back into these arrays in place, and what they reduce is
 *  folded in the tree order into what they return. */
export async function loops(): Promise<Record<string, number[] | string>> {
  const scatter = await scatterExtremes();
  const layoutRows = Array.from({ length: 1024 }, (_, i) => ({
    f0: (i % 16) / 8,
    f1: 1,
    f2: 2,
    f3: 3,
    f4: 4,
    f5: 5,
    f6: 6,
    f7: 7,
  }));
  const layoutOut = new Float32Array(1024);
  const layoutMapped = new Float32Array(1024);
  let layoutSum = 0;
  const layoutResidentOut = array(new Float32Array(1024));
  const layoutDevice = await createDevice({ prefer: ['webgpu'] });
  const layoutFusedOut = layoutDevice.array(new Float32Array(1024));
  configure({ prefer: ['webgpu'] });
  let layoutInvalid = 0;
  try {
    await layoutRead(layoutRows, layoutOut);
    await layoutMap(layoutRows, layoutMapped);
    layoutSum = await layoutTotal(layoutRows);
    // An array of structs on the device is a Buffer of its class (change 0138, Amendment A11, Q4).
    layoutRead(array(LayoutItem, layoutRows), layoutResidentOut);
    // Today's fuse() takes the rows as a host array the call only reads.
    const report = await layoutDevice.fuse((scope) => {
      const intermediate = scope.scratch(1024);
      layoutMap(layoutRows, intermediate);
      fuseMark(intermediate, layoutFusedOut);
    });
    if (report.dispatches !== 1 || report.groups[0]?.fused !== true)
      throw new Error('Default-built object-array calls did not fuse.');
    try {
      await layoutRead([{ ...layoutRows[0]!, f7: 'invalid' } as never], new Float32Array(1));
    } catch (e) {
      if (e instanceof TypeError && e.message.includes('f7')) layoutInvalid = 1;
      else throw e;
    }
  } finally {
    configure({});
  }
  const layoutResident = await layoutResidentOut.read();
  const layoutFused = await layoutFusedOut.read();
  await layoutDevice.dispose();
  const img = new Float32Array(64 * 64);
  await render([1, 0.5, 2, 0.25], 64, img);
  // A kernel function that makes the array it returns (change 0114, S5), on WebGPU.
  configure({ prefer: ['webgpu'] });
  const made = await renderMade([1, 0.5, 2, 0.25], 64).finally(() => configure({}));
  // The same function called on a resource (change 0114, A1 item 7), on WebGPU: each call returns
  // a new Buffer at once, the second call takes the first's, and read() brings the values back.
  configure({ prefer: ['webgpu'] });
  const madeIn = array(Float32Array.from(made));
  const doubled = scaleMade(madeIn, 2);
  const halved = scaleMade(doubled, 0.5);
  const madeOnResource = await halved.read().finally(() => configure({}));
  for (const b of [madeIn, doubled, halved]) b.dispose();
  // A kernel function that grows the array it returns with push (change 0114, S5d), on WebGPU:
  // every iteration pushes, and then two rows of three push.
  configure({ prefer: ['webgpu'] });
  const pushed = await renderPushed([1, 0.5, 2, 0.25], 64).finally(() => configure({}));
  // The pair search (change 0114, A12 Example 2) on WebGPU, required: a count-only first run,
  // then the store run, with the CPU tier's answer beside it.
  const pairXs = Float32Array.from({ length: 400 }, (_, i) => (i * 37) % 101);
  configure({ prefer: ['webgpu'] });
  const pairs = await pairSearch(pairXs, 1.5).finally(() => configure({}));
  configure({ prefer: ['cpu'] });
  const pairsCpu = await pairSearch(pairXs, 1.5).finally(() => configure({}));
  // Two pushing nests, a call that pushes nothing, a call of one element, and a mixed call: the
  // count-only run carries the first nest's total into the second nest's scan.
  const twiceCases: [number[], number][] = [
    [[5], 0],
    [[5], 100],
    [Array.from({ length: 40 }, (_, i) => (i * 37) % 101), 60],
  ];
  const twiceOn = async (tier: 'webgpu' | 'cpu'): Promise<number[]> => {
    const all: number[] = [];
    for (const [xs, r] of twiceCases) {
      configure({ prefer: [tier] });
      const got = await pairTwice(Float32Array.from(xs), r).finally(() => configure({}));
      all.push(...got);
    }
    return all;
  };
  const twiceGpu = await twiceOn('webgpu');
  const twiceCpu = await twiceOn('cpu');
  // An inner loop whose bound reads counts[i] (change 0114, A17): a long input with zeros, an
  // all-zero input, a one-element input, a host-known outer bound, and a counts that is too short.
  const repeatedCases: [number[], number[]][] = [
    [
      Array.from({ length: 300 }, (_, i) => i + 0.5),
      Array.from({ length: 300 }, (_, i) => (i * 7) % 5),
    ],
    [
      [1.5, 2.5, 3.5],
      [0, 0, 0],
    ],
    [[4.5], [3]],
  ];
  const byNCases: [number[], number][] = [
    [[2, 0, 3, 1], 4],
    [[2, 0, 3, 1], 2],
    [[0, 0], 2],
  ];
  const repeatedOn = async (tier: 'webgpu' | 'cpu'): Promise<number[]> => {
    const all: number[] = [];
    for (const [xs, counts] of repeatedCases) {
      configure({ prefer: [tier] });
      const got = await repeatedRuns(Float32Array.from(xs), Uint32Array.from(counts)).finally(() =>
        configure({}),
      );
      all.push(...got);
    }
    for (const [counts, n] of byNCases) {
      configure({ prefer: [tier] });
      all.push(...(await byNRuns(Uint32Array.from(counts), n).finally(() => configure({}))));
    }
    return all;
  };
  const repeatedGpu = await repeatedOn('webgpu');
  const repeatedCpu = await repeatedOn('cpu');
  configure({ prefer: ['webgpu'] });
  const repeatedShort = await repeatedRuns(
    Float32Array.from([1, 2, 3]),
    Uint32Array.from([1]),
  ).then(
    () => 'no error',
    (e: unknown) => String(e),
  );
  configure({});
  const insideNs = [0, 1, 3, 4, 64];
  const insideOn = async (tier: 'webgpu' | 'cpu'): Promise<number[]> => {
    const all: number[] = [];
    for (const n of insideNs) {
      configure({ prefer: [tier] });
      all.push(...(await inside(n).finally(() => configure({}))));
    }
    return all;
  };
  const insideGpu = await insideOn('webgpu');
  const insideCpu = await insideOn('cpu');
  // Route 3: a while that pushes runs on the CPU tier although WebGPU comes first, and a runtime
  // that lists WebGPU alone refuses it with the face's reason.
  const evensOn: number[] = [];
  for (const limit of [0, 1, 9, 64]) {
    configure({ prefer: ['webgpu', 'cpu'] });
    evensOn.push(...(await evens(limit).finally(() => configure({}))));
  }
  configure({ prefer: ['webgpu'] });
  const evensReason = await evens(9).then(
    () => 'no error',
    (e: unknown) => String(e),
  );
  configure({});
  configure({ prefer: ['webgpu'] });
  const kept = await renderKept([1, 0.5, 2, 0.25], 64).finally(() => configure({}));
  // A kernel function that makes an array of vectors and one of structs (change 0114, S5,
  // slice 2), on WebGPU: a vec3 element is padded to 16 bytes on the device, and comes back as
  // its three components one after another.
  configure({ prefer: ['webgpu'] });
  const shade = await shadeMade([1, 0.5, 2, 0.25], 64).finally(() => configure({}));
  configure({ prefer: ['webgpu'] });
  const drifted = await driftMade(100, 0.25).finally(() => configure({}));
  // A struct fill shares one object (change 0114, A8 item 4), on WebGPU: the elements the run did
  // not write are one object, so a write on the host to one of them shows in all of them.
  configure({ prefer: ['webgpu'] });
  const shared = await shareMade(30).finally(() => configure({}));
  shared[1]!.pos = [42, 2, 3, 4];
  const ps = Array.from({ length: 100 }, (_, i) => ({
    pos: [i, 10, 0, 1] as [number, number, number, number],
    vel: [1, 0, -1, 0] as [number, number, number, number],
  }));
  await drift(ps, 0.25);
  const every = new Float32Array(30);
  await odds(every, 10);
  // An array shorter than the loop writes is refused before anything is uploaded.
  const short = await render([1, 0.5, 2, 0.25], 64, new Float32Array(10)).then(
    () => 'no error',
    (e: unknown) => String(e),
  );
  // 300 000 elements: 1172 partials, folded twice more to one.
  const xs = Float32Array.from({ length: 300000 }, (_, i) => Math.sin(i) * 1000.123);
  const scaled = new Float32Array(xs.length);
  const summary = await stats(xs, scaled, 0.5);
  // A kernel function over doubles (the f64 split): the map and a sum and a min over 70 000.
  const dxs = Float64Array.from({ length: 70000 }, (_, i) => 1 + i * 1e-9);
  // WebGPU required, so a fall back to the CPU tier's doubles cannot pass for the emulation.
  configure({ prefer: ['webgpu'] });
  const dsummary = await dstats(dxs, 3).finally(() => configure({}));
  const ints = Int32Array.from({ length: 70000 }, (_, i) => (i % 7) - 3);
  const total = await tally(ints);
  // Buffers (Rule 11.8): uploaded once, kept on the device across the calls, which only
  // queue, and read back once.
  const dev = array(new Float32Array(64 * 64));
  render([1, 0.5, 2, 0.25], 64, dev);
  const devXs = array(xs);
  const devScaled = array(new Float32Array(xs.length));
  // A value on Buffers is a Buffer of one element (change 0138, Amendment A10, Q-C).
  const devSummary = await stats(devXs, devScaled, 0.5).read();
  const bins = new Uint32Array(64);
  await histogram(xs, bins, -1000.123, 64 / 2000.246);
  // Lengths that are no multiple of 4, read inside the iterations (#367), on WebGPU: a plain
  // array, a scatter's bins and a Buffer.
  const stamped = new Uint32Array(5);
  const counted = new Uint32Array(5);
  const devStamped = array(new Uint32Array(7));
  configure({ prefer: ['webgpu'] });
  const residentStamp = await (async () => {
    await stamp(stamped);
    await countMod(
      Uint32Array.from({ length: 12 }, (_, i) => i),
      counted,
    );
    stamp(devStamped);
    return [...(await devStamped.read())];
  })().finally(() => configure({}));
  // An array's methods on a kernel function's array (change 0079), on WebGPU, required: each is
  // a loop of its function's body, so a fall back to the CPU tier cannot pass for it.
  const mxs = Float32Array.from({ length: 10000 }, (_, i) => Math.sin(i * 0.37) * 10);
  const mout = new Float32Array(10000);
  const mys = Int32Array.from({ length: 5000 }, (_, i) => (i * 7919) % 1000);
  configure({ prefer: ['webgpu'] });
  const [methodStatsOut, methodSearchOut] = await (async () => {
    const stats4 = await methodStats(mxs, 9.99);
    await methodFill(mxs, mout, 9.5);
    const search = [...(await methodSearch(mys, 123)), ...(await methodSearch(mys, 1000))];
    return [[...stats4], search];
  })().finally(() => configure({}));
  // A loop that pushes (change 0078), on WebGPU, required: 10 000 iterations, so the scan runs
  // over runs of 40 slots; a capacity the pushes exceed; a threshold none passes; and two pushes
  // in one iteration.
  const pxs = Float32Array.from({ length: 10000 }, (_, i) => Math.sin(i * 0.37) * 10);
  const pOut = new Uint32Array(600).fill(7);
  const pShort = new Uint32Array(16).fill(7);
  const pNone = new Uint32Array(4).fill(7);
  const pPairs = new Uint32Array(1000).fill(7);
  configure({ prefer: ['webgpu'] });
  const pushCounts = await (async () => [
    await pushAbove(pxs, 9.9, pOut),
    await pushAbove(pxs, 9.9, pShort),
    await pushAbove(pxs, 11, pNone),
    await pushPairs(
      Uint32Array.from({ length: 1000 }, (_, i) => (i * 7919) % 1000),
      pPairs,
    ),
  ])().finally(() => configure({}));
  // The same loop that pushes between two array loops in one fuse plan of a WebGPU device, and
  // each call a plan of its own: both give the bits of a sequential run (Rule 11.13).
  const pushFused = async (fused: boolean): Promise<number[]> => {
    const fdev = await createDevice({ prefer: ['webgpu'] });
    const xs = fdev.array(pxs);
    const ys = fdev.array(pxs.length, 'f32');
    const out = fdev.array(new Uint32Array(600).fill(7));
    const zs = fdev.array(pxs.length, 'f32');
    let n = 0;
    // Called only inside fuse(), where the call returns its promise (as `fusedSum` above).
    const keep = (): void =>
      void (pushAbove(ys, 19.8, out) as unknown as Promise<number>).then((c) => (n = c));
    if (fused)
      await fdev.fuse(() => {
        void fuseScale(xs, ys, 2);
        keep();
        void fuseMark(xs, zs);
      });
    else {
      await fdev.fuse(() => void fuseScale(xs, ys, 2));
      await fdev.fuse(keep);
      await fdev.fuse(() => void fuseMark(xs, zs));
    }
    const got = [n, ...(await out.read()), ...(await zs.read()).subarray(0, 64)];
    await fdev.dispose();
    return got;
  };
  const pushFusedOut = await pushFused(true);
  const pushApartOut = await pushFused(false);
  // The WebGL2 tier, required (Rule 11.8): a map that writes one f32 array at `i` runs as a
  // fragment program, one texel per iteration.
  // A bank of filters built with the class's own constructor (change 0109), handed to the kernel
  // function as the structs they are: its loop on WebGPU, required, so a fall back to the CPU tier
  // cannot pass for it, and each instance written back in place, an instance still.
  const bank = Array.from({ length: 64 }, (_, i) => new OnePole(0.01 * (i + 1)));
  const bankKept = [...bank];
  const bankXs = Float32Array.from({ length: 64 * 16 }, (_, i) => Math.sin(i * 0.37));
  const bankOut = new Float32Array(64 * 16);
  configure({ prefer: ['webgpu'] });
  await runFilters(bankOut, bankXs, bank, 16).finally(() => configure({}));
  const glImg = new Float32Array(64 * 64);
  const glSkip = Float32Array.from({ length: 512 }, () => -1);
  const glXs = Float32Array.from({ length: 512 }, (_, i) => Math.sin(i) * 10);
  let glMade: Float32Array = new Float32Array(0);
  try {
    configure({ prefer: ['webgl2'] });
    await render([1, 0.5, 2, 0.25], 64, glImg);
    await scaleNonNegative(glXs, glSkip, 0.5);
    // The array a kernel function makes, on WebGL2, required (change 0114, A1 item 8).
    glMade = await renderMade([1, 0.5, 2, 0.25], 64);
  } finally {
    configure({});
  }
  return {
    glRender: [...glImg],
    glMade: [...glMade],
    ...scatter,
    layout: [...layoutOut],
    layoutMapped: [...layoutMapped],
    layoutResident: [...layoutResident],
    layoutFused: [...layoutFused],
    layoutChecks: [layoutSum, layoutInvalid, layoutRows[0]!.f7],
    glSkip: [...glSkip],
    render: [...img],
    renderMade: [...made],
    scaleMade: [...madeOnResource],
    renderPushed: [...pushed],
    renderKept: [...kept],
    pairSearch: [...pairs],
    pairSearchCpu: [...pairsCpu],
    pairTwice: twiceGpu,
    repeatedRuns: repeatedGpu,
    repeatedRunsCpu: repeatedCpu,
    pairTwiceCpu: twiceCpu,
    inside: insideGpu,
    insideCpu,
    evens: evensOn,
    evensReason,
    repeatedShort,
    shadeMade: [...shade],
    driftMade: drifted.flatMap((p) => [...p.pos, ...p.vel]),
    shareMade: [
      ...shared.map((p) => shared.indexOf(p)),
      ...shared.flatMap((p) => [...p.pos, ...p.vel]),
    ],
    drift: ps.flatMap((p) => [...p.pos, ...p.vel]),
    odds: [...every],
    stats: [...summary],
    scaled: [...scaled.subarray(0, 256)],
    tally: [total],
    histogram: [...bins],
    stamp: [...stamped],
    countMod: [...counted],
    residentStamp,
    residentRender: [...(await dev.read())],
    residentStats: [...devSummary],
    residentScaled: [...(await devScaled.read()).subarray(0, 256)],
    doubleScaled: [...dxs.subarray(0, 256)],
    doubleStats: [...dsummary],
    short,
    methodStats: methodStatsOut,
    methodFill: [...mout.filter((x) => x !== 9.5)],
    methodSearch: methodSearchOut,
    pushCounts,
    pushAbove: [...pOut],
    pushShort: [...pShort],
    pushNone: [...pNone],
    pushPairs: [...pPairs],
    pushFused: pushFusedOut,
    pushApart: pushApartOut,
    filterBankGpu: [...bankOut],
    filterStatesGpu: bank.map((p) => p.z),
    filterKeptGpu: bank.map((p, i) => (p === bankKept[i] && p instanceof OnePole ? 1 : 0)),
  };
}
