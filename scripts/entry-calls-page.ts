// ═══ The compile gate's entry-call leg, the half that runs in the page (Rule 8.24, change 0016) ═══
//
// `scripts/entry-calls.ts` bundles this file with each `.shade.ts` example's generated host
// module (the module the Vite plugin writes) and `typeshade/runtime`, so the calls below go
// through exactly what an application calls. For each callable entry:
//
//   - a `@compute` entry is called once on WebGPU, once on WebGL2 (the pass program of change
//     0054) and once on the CPU tier, each with its own copy of the same bindings, and every
//     storage binding it writes is compared;
//   - the same compute entry is dispatched once more by the program runtime (`typeshade/runtime`,
//     change 0025, Rule 11.11) from the module's manifest, with the same values, its written bindings the
//     host's own buffers read back, and compared with the call's;
//   - and once more by a program runtime of the WebGL2 tier (change 0054), from the pass program
//     the manifest carries, its written bindings' device copies read back, and compared with the
//     call's; an entry whose manifest carries none is reported as skipped with its reason;
//   - a full-screen `@fragment` entry is drawn into a canvas on WebGPU, on WebGL2 and on the
//     CPU tier, and each frame is compared with WebGPU's pixel by pixel.
//
// A tier that does not support the entry yet (a barrier or a texture on the CPU tier, a texture
// on WebGL2's compute tier, a storage buffer in a WebGL2 draw) is reported as skipped with the reason
// the host face gives, never passed silently.
//
// The program cases (`PROGRAM_CASES` in `scripts/compute-case.ts`) reach a texture the call layer
// has no host value for, so each is dispatched by the program runtime alone, on WebGPU and on its
// WebGL2 tier, with textures the page makes alike on both, and WebGL2 is held to WebGPU: the
// storage array it writes and every storage texture, read back as bytes.
//
// The bindings are made from the layouts in the face: the same deterministic values on every
// tier, small enough that an index an entry computes from them stays in range.
//
// The program tier draws as well as dispatches (issue #392, Rule 11.11). `renderFrames` loads the
// programs of `scripts/render-case.ts` on the same runtime, and again on a runtime of the
// WebGL2 tier (change 0054), and draws its two frames the way a host does: a sky pass and two indexed draws in one `frame.pass()` under a reversed depth
// test, a second pass that loads what the first drew and draws from the host's own buffers, and a
// mesh whose vertices the shader pulls from a storage buffer. It reads colour and depth back, for
// the gate to hold to the picture the case computes, and draws the frames again with a depth test
// the scene does not want, which the gate must see differ (AGENTS.md#gate-discipline).

import { configure } from '../src/runtime/host/runtime.js';
import { observeDrawShaders } from '../journeys/_host-import/src/draw-shader-observer.js';
import {
  runAliasFixture,
  verifyAliasArtifacts,
  type AliasFixture,
} from '../journeys/_host-import/src/pure-alias-checks.js';
import {
  byteSize,
  pack,
  readInto,
  type DrawBinding,
  type Layout,
  type LayoutNumber,
} from '../src/core/host-entry.js';
import {
  createDevice,
  array,
  type CompareFunction,
  type Pack,
  type Device,
  type Texture,
} from '../src/runtime.js';
import { copyOf, handleOf, ResidentArrayState } from '../src/core/resident.js';
import { texelOf, type ProgramCase, type ProgramTexture } from './compute-case.js';
import {
  positions,
  rowsOf,
  vertices,
  FAR,
  FAR_AWAY,
  MID,
  NEAR,
  PLACE_A,
  PLACE_B,
  PLACED_A,
  PLACED_B,
  placement,
  Q,
  ROW_A,
  ROW_B,
  SIZE as RENDER_SIZE,
  SKY,
  T,
  TEXEL,
  TEXTURED,
  type FrameName,
  type Programs,
  type Readback,
} from './render-case.js';
import {
  runSamplerPairs,
  type SamplerPairReport,
  type SamplerPairRun,
} from './sampler-pair-cases.js';
import {
  runKernelLengths,
  type KernelLengthModule,
  type KernelLengthReport,
} from './kernel-length-cases.js';
import {
  runBareUniforms,
  type BareUniformRun,
  type BareUniformReport,
} from './bare-uniform-cases.js';

/** One callable entry of one example, as `scripts/entry-calls.ts` lists it. */
export interface EntryCase {
  readonly id: string;
  readonly kind: 'compute' | 'fragment';
  readonly name: string;
  readonly bindings: readonly DrawBinding[];
  /** Why the CPU tier does not run it yet (a barrier or a texture; Rule 8.24), when it does not. */
  readonly noCpu?: string;
  /** Why the WebGL2 tier does not draw it yet, when it does not (a fragment entry). */
  readonly noGl?: string;
  readonly call: (...args: unknown[]) => Promise<void>;
  /** The module's manifest, its default export, which the program runtime loads. */
  readonly manifest: Pack;
  /** The two binding-free fixtures of change 0125 alone run the argument/flavor matrix. */
  readonly emptyBindings?: 'plain' | 'guard';
}

/** What one tier did against the reference tier: its worst difference, or why it did not run. */
export interface TierVerdict {
  readonly tier: string;
  readonly worst?: number;
  readonly values?: number;
  readonly skipped?: string;
  readonly error?: string;
}

export interface EntryVerdict {
  readonly id: string;
  readonly kind: 'compute' | 'fragment';
  readonly name: string;
  /** What the reference tier produced: how many written values the WebGPU call changed, so a
   *  call that compares nothing cannot pass, or how many distinct colours its frame holds. */
  readonly changed?: number;
  /** The reference tier's own failure, when it could not run at all. */
  readonly error?: string;
  readonly tiers: readonly TierVerdict[];
}

export interface EntryReport {
  /** The instrument: a comparison against a copy with one value changed must report it. */
  readonly perturbedReported: boolean;
  readonly verdicts: readonly EntryVerdict[];
  /** The render case (`scripts/render-case.ts`): each frame drawn through the program runtime as
   *  a host writes it, and again with the scene's depth test wrong on purpose. */
  readonly render: {
    readonly right: Readonly<Record<FrameName, Readback>>;
    readonly wrong: Readonly<Record<FrameName, Readback>>;
  };
  /** The same frames on a runtime of the WebGL2 tier (change 0054). */
  readonly glRender: EntryReport['render'];
  /** The `passes` frame drawn into a canvas by a runtime on its WebGL2 context. */
  readonly glCanvas: Readback;
  /** #448: conflicting sampler refusals and valid single-pair render readbacks. */
  readonly samplers: SamplerPairReport;
  /** #689: checked element lengths and independent outputs on all three kernel tiers. */
  readonly kernelLengths: KernelLengthReport;
  /** Change 0127: bare host values on both draw paths, with live block/guard instruments. */
  readonly bareUniforms: BareUniformReport;
}

/** A runtime-sized array's element count, and a canvas's side. */
const N = 256;
const SIZE = 32;

// ─── the bindings ────────────────────────────────────────────────────────────────────────────

/** The `k`-th deterministic value of a number type: small, and exact in f32. */
function numberAt(t: LayoutNumber, k: number): number {
  if (t === 'f32' || t === 'f64') return ((k * 37) % 17) / 8 - 1;
  if (t === 'i32') return ((k * 7) % 11) - 5;
  return (k * 7) % 11;
}

const TYPED = {
  f32: Float32Array,
  i32: Int32Array,
  u32: Uint32Array,
  f64: Float64Array,
} as const;

/** A host value for `l`, as the host view types it, numbered from `k.n`. */
function valueOf(l: Layout, boxed: boolean, k: { n: number }): unknown {
  switch (l.k) {
    case 's': {
      const v = numberAt(l.t, k.n++);
      return boxed ? TYPED[l.t].of(v) : v;
    }
    case 'v':
      return Array.from({ length: l.n }, () => numberAt(l.t, k.n++));
    case 'm':
      return Array.from({ length: l.c * l.r }, () => numberAt('f32', k.n++));
    case 'a': {
      const count = l.n ?? N;
      if (l.n === null && (l.e.k === 's' || l.e.k === 'v')) {
        const t = l.e.t;
        const lanes = l.e.k === 'v' ? l.e.n : 1;
        const out = new TYPED[t](count * lanes);
        for (let i = 0; i < out.length; i++) out[i] = numberAt(t, k.n++);
        return out;
      }
      return Array.from({ length: count }, () => valueOf(l.e, false, k));
    }
    case 'o':
      return Object.fromEntries(l.f.map(([name, , fl]) => [name, valueOf(fl, false, k)]));
  }
}

/** The bindings object, fresh: each tier gets its own copy of the same values. */
function bindingsOf(c: EntryCase): Record<string, unknown> {
  const k = { n: 1 };
  const out: Record<string, unknown> = {};
  for (const b of c.bindings) {
    if (b.space === 'uniform' || b.space === 'storage')
      out[b.name] = valueOf(b.layout, b.writes && b.layout.k === 's', k);
    else if ('guard' in b)
      continue; // the `_fp64` guard is the runtime's to bind
    else if (b.space === 'texture') out[b.name] = imageOf();
    else out[b.name] = { filter: 'nearest', address: 'repeat' };
  }
  return out;
}

/** An 8x8 image, each texel its own colour. */
function imageOf(): ImageData {
  const img = new ImageData(8, 8);
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) img.data.set([i * 32, j * 32, (i + j) * 16, 255], 4 * (j * 8 + i));
  return img;
}

/** Every number a value holds, in order. */
function flat(v: unknown): number[] {
  if (typeof v === 'number') return [v];
  if (ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<number>);
  if (Array.isArray(v)) return v.flatMap(flat);
  if (typeof v === 'object' && v !== null) return Object.values(v).flatMap(flat);
  return [];
}

/** The worst difference of `got` from `want`, relative to 1 or the value's own size; `Infinity`
 *  when the lengths differ. NaN matches NaN. */
export function worstOf(want: readonly number[], got: readonly number[]): number {
  if (want.length !== got.length) return Infinity;
  let worst = 0;
  want.forEach((w, i) => {
    const g = got[i]!;
    if (Number.isNaN(w) && Number.isNaN(g)) return;
    const d = Math.abs(w - g) / Math.max(1, Math.abs(w));
    worst = Math.max(worst, Number.isNaN(d) ? Infinity : d);
  });
  return worst;
}

// ─── the calls ───────────────────────────────────────────────────────────────────────────────

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The storage bindings the entry writes, flattened, before and after one call on `tier`. */
async function computeOn(
  c: EntryCase,
  tier: 'webgpu' | 'webgl2' | 'cpu',
): Promise<{ before: number[]; after: number[] }> {
  const bindings = bindingsOf(c);
  const written = (): number[] =>
    c.bindings
      .filter((b) => b.space === 'storage' && b.writes)
      .flatMap((b) => flat(bindings[b.name]));
  const before = written();
  configure({ prefer: [tier] });
  try {
    await c.call(bindings, 1);
  } finally {
    configure({});
  }
  return { before, after: written() };
}

/** A canvas whose first context is `kind`, so a draw into it keeps that tier. */
function canvas(kind?: 'webgl2' | '2d'): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = SIZE;
  el.height = SIZE;
  if (kind === 'webgl2')
    el.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (kind === '2d') el.getContext('2d', { alpha: false });
  return el;
}

/** The canvas's pixels, RGBA, read in the task that drew them. */
function pixels(el: HTMLCanvasElement): number[] {
  const copy = document.createElement('canvas');
  copy.width = SIZE;
  copy.height = SIZE;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(el, 0, 0);
  return [...ctx.getImageData(0, 0, SIZE, SIZE).data];
}

type EmptyDraw = { form: 'omitted' | 'undefined' | 'object'; flavor: 'float' | 'integer' };

async function drawOn(c: EntryCase, kind?: 'webgl2' | '2d', empty?: EmptyDraw): Promise<number[]> {
  const el = canvas(kind);
  if (empty !== undefined)
    configure({ prefer: [kind === '2d' ? 'cpu' : (kind ?? 'webgpu')], fp64Flavor: empty.flavor });
  try {
    if (empty?.form === 'omitted') await c.call(el);
    else if (empty?.form === 'undefined') await c.call(el, undefined);
    else await c.call(el, bindingsOf(c));
    // A canvas hands out only the kind of context it gave first: WebGPU drew this one, or the
    // reference is some other tier and the comparison would be with itself.
    if ((kind === undefined || empty !== undefined) && el.getContext(kind ?? 'webgpu') === null)
      throw new Error(`the draw did not run on ${kind ?? 'webgpu'}`);
    return pixels(el);
  } finally {
    if (empty !== undefined) configure({});
  }
}

/** Three argument forms, each held to plain JavaScript pixels and to the explicit object.
 *  Actual shader creation proves both WebGPU flavors ran, including the float guard. */
async function emptyBindingsVerdict(c: EntryCase): Promise<EntryVerdict> {
  const tiers: TierVerdict[] = [];
  let changed = 0;
  const expected: number[] = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const band = (12345.678 + (x + 0.5) * 0.000001) * 1000;
      expected.push(
        ...(c.emptyBindings === 'guard'
          ? [band - Math.floor(band), (y + 0.5) / 32, 0, 1]
          : [(x + 0.5) / 32, (y + 0.5) / 32, 0.25, 1]
        ).map((v) => v * 255),
      );
    }
  const observed = c.emptyBindings === 'guard' ? observeDrawShaders(c.name) : undefined;
  const modes = [
    { tier: 'webgpu float', kind: undefined, flavor: 'float' },
    ...(c.emptyBindings === 'guard'
      ? ([{ tier: 'webgpu integer', kind: undefined, flavor: 'integer' }] as const)
      : []),
    { tier: 'webgl2', kind: 'webgl2', flavor: 'float' },
    { tier: 'cpu', kind: '2d', flavor: 'float' },
  ] as const;
  try {
    for (const { tier, kind, flavor } of modes) {
      observed?.select(flavor);
      let reference: number[] | undefined;
      for (const form of ['object', 'omitted', 'undefined'] as const) {
        try {
          const got = await drawOn(c, kind, { form, flavor });
          if (got.length !== expected.length)
            throw new Error('the draw returned the wrong pixel count');
          if (form === 'object') reference = got;
          else {
            const explicit = reference;
            if (explicit === undefined || got.some((v, i) => v !== explicit[i]))
              throw new Error(`${form} differs from the explicit empty bindings object`);
          }
          if (tier === 'webgpu float' && form === 'object') {
            const colours = new Set<number>();
            for (let i = 0; i < got.length; i += 4)
              colours.add((got[i]! << 16) | (got[i + 1]! << 8) | got[i + 2]!);
            changed = colours.size;
          }
          const worst = Math.max(...got.map((v, i) => Math.abs(v - expected[i]!)));
          tiers.push({ tier: `${tier} ${form}`, worst, values: got.length });
        } catch (e) {
          tiers.push({ tier: `${tier} ${form}`, error: message(e) });
        }
      }
    }
    observed?.verify();
  } catch (e) {
    tiers.push({ tier: 'fp64 flavor instrument', error: message(e) });
  } finally {
    observed?.close();
  }
  return { id: c.id, kind: c.kind, name: c.name, changed, tiers };
}

let programRuntime: Promise<Device> | undefined;

/** Direct/alias/chain results must match independent arithmetic and each other. */
async function aliasVerdicts(fixtures: readonly AliasFixture[]): Promise<EntryVerdict[]> {
  verifyAliasArtifacts(fixtures);
  const verdicts: EntryVerdict[] = [];
  let direct: Record<string, number[] | string> | undefined;
  for (const fixture of fixtures) {
    const results = await runAliasFixture(fixture);
    direct ??= results;
    if (Object.keys(results).length !== 15)
      throw new Error(`${fixture.name}: the alias fixture did not exercise all fifteen calls`);
    for (const kind of ['compute', 'render', 'empty'] as const) {
      const expected: number[] = [];
      if (kind === 'compute') {
        for (let i = 0; i < 32; i++) expected.push(i * 0.375 + 1);
      } else {
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < 32; x++)
            expected.push(
              ...[(x + 0.5) / 32, (y + 0.5) / 32, kind === 'empty' ? 0.25 : 0.375, 1].map(
                (v) => v * 255,
              ),
            );
      }
      const tiers: TierVerdict[] = [];
      let changed = 0;
      for (const [key, got] of Object.entries(results).filter(([key]) =>
        key.startsWith(`${kind} `),
      )) {
        const tier = key.slice(kind.length + 1);
        if (typeof got === 'string') {
          tiers.push({ tier, error: got });
          continue;
        }
        const baseline = direct[key];
        const explicit = results[`empty ${tier.split(' ')[0]} object`];
        if (
          !Array.isArray(baseline) ||
          got.length !== expected.length ||
          got.some((value, i) => value !== baseline[i]) ||
          (kind === 'empty' &&
            (!Array.isArray(explicit) || got.some((value, i) => value !== explicit[i])))
        ) {
          tiers.push({
            tier,
            error: 'alias pixels/values differ from the direct or explicit-object call',
          });
          continue;
        }
        if (tier === 'webgpu' || tier === 'webgpu object') {
          if (kind === 'compute') changed = got.filter((v) => v !== 0).length;
          else {
            const colours = new Set<number>();
            for (let i = 0; i < got.length; i += 4)
              colours.add((got[i]! << 16) | (got[i + 1]! << 8) | got[i + 2]!);
            changed = colours.size;
          }
        }
        tiers.push({
          tier,
          values: got.length,
          worst:
            kind === 'compute'
              ? worstOf(expected, got)
              : Math.max(...got.map((v, i) => Math.abs(v - expected[i]!))),
        });
      }
      verdicts.push({
        id: `case:shader-alias-${fixture.name}`,
        name: kind,
        kind: kind === 'compute' ? 'compute' : 'fragment',
        changed,
        tiers,
      });
    }
  }
  return verdicts;
}

/** The storage bindings the entry writes, flattened, after one dispatch by the program runtime
 *  from the manifest: the written bindings are GPU buffers the page makes, filled with the same
 *  values and read back, and every other value is the runtime's to pack. */
async function computeOnProgram(c: EntryCase): Promise<number[]> {
  const rt = await (programRuntime ??= createDevice({ prefer: ['webgpu', 'webgl2'] }));
  const device = rt.native as unknown as {
    createBuffer(d: object): {
      mapAsync(m: number): Promise<void>;
      getMappedRange(): ArrayBuffer;
      unmap(): void;
      destroy(): void;
    };
    createTexture(d: object): object;
    queue: {
      writeBuffer(b: object, o: number, d: ArrayBuffer): void;
      writeTexture(d: object, data: ArrayBufferView, l: object, s: readonly number[]): void;
    };
  };
  const pipeline = await rt.load(c.manifest).compute(c.name);
  const values = bindingsOf(c);
  const given: Record<string, unknown> = {};
  const written: {
    name: string;
    layout: Layout;
    size: number;
    buffer: object;
    staging: ReturnType<typeof device.createBuffer>;
  }[] = [];
  for (const b of c.bindings) {
    if ('guard' in b) continue;
    const v = values[b.name];
    if (b.space === 'storage' && b.writes) {
      const bytes = new ArrayBuffer(byteSize(b.layout, v, b.name));
      pack(new DataView(bytes), 0, b.layout, v, b.name, b.layout.k === 's');
      const buffer = device.createBuffer({ size: bytes.byteLength, usage: 0x80 | 0x4 | 0x8 });
      device.queue.writeBuffer(buffer, 0, bytes);
      const staging = device.createBuffer({ size: bytes.byteLength, usage: 0x1 | 0x8 });
      written.push({ name: b.name, layout: b.layout, size: bytes.byteLength, buffer, staging });
      given[b.name] = buffer;
    } else if (b.space === 'texture') {
      const img = v as ImageData;
      const texture = device.createTexture({
        size: [img.width, img.height, 1],
        format: 'rgba8unorm',
        usage: 0x4 | 0x2,
      });
      device.queue.writeTexture({ texture }, img.data, { bytesPerRow: img.width * 4 }, [
        img.width,
        img.height,
        1,
      ]);
      given[b.name] = texture;
    } else if (b.space === 'sampler') given[b.name] = rt.sampler(v as object);
    else given[b.name] = v;
  }
  const frame = rt.frame();
  frame.dispatch(pipeline, given, 1);
  const encoder = frame.encoder as {
    copyBufferToBuffer(s: object, so: number, d: object, dO: number, n: number): void;
  };
  for (const w of written) encoder.copyBufferToBuffer(w.buffer, 0, w.staging, 0, w.size);
  await frame.submit();
  const out: number[] = [];
  for (const w of written) {
    await w.staging.mapAsync(1);
    const dv = new DataView(w.staging.getMappedRange().slice(0));
    w.staging.unmap();
    const target = values[w.name];
    const read = readInto(dv, 0, w.layout, target);
    out.push(...flat(read === undefined ? target : read));
  }
  return out;
}

let glRuntime: Promise<Device> | undefined;

/** The storage bindings the entry writes, flattened, after one dispatch by a program runtime of
 *  the WebGL2 tier (change 0054) from the manifest's pass program: each written binding a
 *  device copy, read back once the frame is submitted, and every other value the runtime's to
 *  pack. A scalar the call takes boxed is given as the number it holds. */
async function computeOnProgramGl(c: EntryCase): Promise<number[]> {
  const rt = await (glRuntime ??= createDevice({ prefer: ['webgl2'] }));
  if (rt.tier !== 'webgl2') throw new Error(`the runtime runs on ${rt.tier}, not webgl2`);
  const pipeline = await rt.load(c.manifest).compute(c.name);
  const values = bindingsOf(c);
  const given: Record<string, unknown> = {};
  const written: { name: string; scalar: boolean; handle: { read(): Promise<unknown> } }[] = [];
  for (const b of c.bindings) {
    if ('guard' in b) continue;
    const v = values[b.name];
    if (b.space === 'storage' && b.writes) {
      const scalar = b.layout.k === 's';
      // The device copy a written binding is read back from, as the call layer keeps one. `array()`
      // makes it for a typed array only (change 0138, Amendment A11, Q3 and Q4), so the gate makes
      // the state itself for a boxed scalar and a struct.
      const handle = handleOf(new ResidentArrayState(scalar ? flat(v)[0] : copyOf(v, b.name)));
      written.push({ name: b.name, scalar, handle });
      given[b.name] = handle;
    } else if (b.space === 'texture') {
      // A texture of the runtime holding the image, as a host that draws into it and reads it
      // back would have one.
      const img = v as ImageData;
      const texture = rt.texture({ size: [img.width, img.height], format: 'rgba8unorm' });
      const gl = rt.native as WebGL2RenderingContext;
      gl.bindTexture(gl.TEXTURE_2D, texture.texture as WebGLTexture);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        img.width,
        img.height,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        img.data,
      );
      gl.bindTexture(gl.TEXTURE_2D, null);
      given[b.name] = texture;
    } else if (b.space === 'sampler') given[b.name] = rt.sampler(v as object);
    else given[b.name] = v;
  }
  const frame = rt.frame();
  frame.dispatch(pipeline, given, 1);
  await frame.submit();
  const out: number[] = [];
  for (const w of written) out.push(...flat(await w.handle.read()));
  return out;
}

// The formats of the case's depth attachment and colour target.
const DEPTH = 'depth32float';
const COLOR = 'rgba8unorm';

/** A frame of the render case: what it draws through the program runtime, colour and depth read
 *  back as bytes and floats. `sceneCompare` is the depth test of the mesh pipelines: `'greater'`,
 *  which a reversed projection needs, or a wrong one, for the gate's instrument. */
type CaseFrame = (
  rt: Device,
  programs: Programs,
  sceneCompare: CompareFunction,
) => Promise<Readback>;

/** The host's own buffer of `data`, on the runtime's tier: a `GPUBuffer` on WebGPU, a
 *  `WebGLBuffer` on WebGL2 (change 0054). */
function hostBuffer(rt: Device, data: ArrayBufferView, use: 'vertex' | 'index'): object {
  if (rt.tier === 'webgl2') {
    const gl = rt.native as WebGL2RenderingContext;
    const target = use === 'vertex' ? gl.ARRAY_BUFFER : gl.ELEMENT_ARRAY_BUFFER;
    const b = gl.createBuffer()!;
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    gl.bindBuffer(target, null);
    return b;
  }
  const device = rt.native as GPUDevice;
  const b = device.createBuffer({
    size: Math.ceil(data.byteLength / 4) * 4,
    usage:
      (use === 'vertex' ? GPUBufferUsage.VERTEX : GPUBufferUsage.INDEX) | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(b, 0, data as BufferSource);
  return b;
}

/** A frame's colour and depth read back: colour as bytes, depth as floats. */
async function readBack(color: Texture, depth: Texture): Promise<Readback> {
  return { color: [...(await color.read())], depth: [...(await depth.readFloats())] };
}

/** The `passes` frame: a sky pass and two indexed draws in one `frame.pass()`, depth cleared to 0
 *  for a reversed projection; then a second pass that loads both attachments and draws a triangle
 *  from the host's own vertex and index buffers. */
const passesFrame: CaseFrame = (rt, programs, sceneCompare) => passes(rt, programs, sceneCompare);

/** The `passes` frame, its colour drawn into a texture of the runtime, or into `canvas`, the
 *  canvas of the runtime's WebGL2 context (change 0054), read back through a 2D canvas. */
async function passes(
  rt: Device,
  programs: Programs,
  sceneCompare: CompareFunction,
  canvas?: HTMLCanvasElement,
): Promise<Readback> {
  // The sky is drawn behind everything and writes no depth; the scene compares as it is given.
  const sky = await rt.load(programs.sky).render({
    targets: [COLOR],
    depth: { format: DEPTH, compare: 'always', write: false },
  });
  const mesh = await rt.load(programs.mesh).render({
    targets: [COLOR],
    depth: { format: DEPTH, compare: sceneCompare },
  });
  const texture = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: COLOR });
  const color = canvas === undefined ? texture : (rt.native as object);
  const depth = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: DEPTH });
  const hostVertices = hostBuffer(rt, vertices(MID), 'vertex');
  // Three `uint16` indices are six bytes and a write takes a multiple of four: a fourth pads
  // it, and the draw counts three.
  const hostIndices = hostBuffer(rt, new Uint16Array([0, 1, 2, 0]), 'index');
  const f = rt.frame();
  f.pass(
    { color: [{ target: color, clear: [1, 0, 1, 1] }], depth: { target: depth, clear: 0 } },
    (p) => {
      p.draw(sky, { sky: SKY }, { count: 3 });
      p.draw(
        mesh,
        { tint: { color: NEAR.tint } },
        { vertices: vertices(NEAR), indices: new Uint16Array([0, 1, 2, 0, 2, 3]), count: 6 },
      );
      p.draw(
        mesh,
        { tint: { color: FAR.tint } },
        { vertices: vertices(FAR), indices: new Uint32Array([0, 1, 2, 2, 3, 0]), count: 6 },
      );
    },
  );
  f.pass(
    { color: [{ target: color, load: 'load' }], depth: { target: depth, load: 'load' } },
    (p) =>
      p.draw(
        mesh,
        { tint: { color: MID.tint } },
        { vertices: hostVertices, indices: { buffer: hostIndices, format: 'uint16' }, count: 3 },
      ),
  );
  await f.submit();
  if (canvas === undefined) return readBack(texture, depth);
  const copy = document.createElement('canvas');
  copy.width = RENDER_SIZE;
  copy.height = RENDER_SIZE;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  return {
    color: [...ctx.getImageData(0, 0, RENDER_SIZE, RENDER_SIZE).data],
    depth: [...(await depth.readFloats())],
  };
}

/** The `pulled` frame: vertex pulling, the way a host's renderer draws a mesh it keeps in storage.
 *  The vertex entry reads its positions from a storage `Buffer` by `vertex_index`; the triangle
 *  is indexed with a `Uint16Array` of three (six bytes, which the runtime pads), and the
 *  rectangle with the host's own `GPUBuffer` of `uint32` indices. */
const pulledFrame: CaseFrame = async (rt, programs, sceneCompare) => {
  const pulled = await rt.load(programs.pulled).render({
    targets: [COLOR],
    depth: { format: DEPTH, compare: sceneCompare },
  });
  const color = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: COLOR });
  const depth = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: DEPTH });
  const verts = array(new Float32Array([...positions(Q), ...positions(T)]));
  const quadIndices = hostBuffer(rt, new Uint32Array([0, 1, 2, 0, 2, 3]), 'index');
  const f = rt.frame();
  f.pass(
    { color: [{ target: color, clear: [0, 0, 0, 1] }], depth: { target: depth, clear: 0 } },
    (p) => {
      p.draw(
        pulled,
        { verts, tint: { color: T.tint } },
        { indices: new Uint16Array([6, 5, 4]), count: 3 },
      );
      p.draw(
        pulled,
        { verts, tint: { color: Q.tint } },
        { indices: { buffer: quadIndices, format: 'uint32' }, count: 6 },
      );
    },
  );
  await f.submit();
  return readBack(color, depth);
};

/** The `groups` frame (change 0190): a uniform in group 0 and one in group 1, each at slot 0. */
const groupsFrame: CaseFrame = async (rt, programs, sceneCompare) => {
  const grouped = await rt.load(programs.groups).render({
    targets: [COLOR],
    depth: { format: DEPTH, compare: sceneCompare },
  });
  const color = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: COLOR });
  const depth = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: DEPTH });
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const f = rt.frame();
  f.pass(
    { color: [{ target: color, clear: [0, 0, 0, 1] }], depth: { target: depth, clear: 0 } },
    (p) => {
      p.draw(
        grouped,
        { tint: { color: PLACED_A.tint }, place: placement(...PLACE_A) },
        { vertices: vertices(PLACED_A), indices, count: 6 },
      );
      p.draw(
        grouped,
        { tint: { color: PLACED_B.tint }, place: placement(...PLACE_B) },
        { vertices: vertices(PLACED_B), indices, count: 6 },
      );
    },
  );
  await f.submit();
  return readBack(color, depth);
};

/** The `groupedTexture` frame (change 0190): a sampler in group 0 and its texture in group 1. The
 *  render case runs on the WebGPU and WebGL2 tiers only, since the CPU tier binds buffers and no
 *  texture. */
const groupedTextureFrame: CaseFrame = async (rt, programs, sceneCompare) => {
  const grouped = await rt.load(programs.groupedTexture).render({
    targets: [COLOR],
    depth: { format: DEPTH, compare: sceneCompare },
  });
  const color = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: COLOR });
  const depth = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: DEPTH });
  const tex = rt.texture({ size: [1, 1], format: COLOR });
  tex.write(TEXEL);
  const f = rt.frame();
  f.pass(
    { color: [{ target: color, clear: [0, 0, 0, 1] }], depth: { target: depth, clear: 0 } },
    (p) =>
      p.draw(
        grouped,
        { smp: rt.sampler({ filter: 'nearest' }), tex },
        {
          vertices: vertices(TEXTURED),
          indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
          count: 6,
        },
      ),
  );
  await f.submit();
  return readBack(color, depth);
};

/** The `doubles` frame: two rectangles pulled from one storage buffer whose rows hold doubles, an
 *  f32 and a u32, seen from an `eye` of doubles. */
const doublesFrame: CaseFrame = async (rt, programs, sceneCompare) => {
  const doubles = await rt.load(programs.doubles).render({
    targets: [COLOR],
    depth: { format: DEPTH, compare: sceneCompare },
  });
  const color = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: COLOR });
  const depth = rt.texture({ size: [RENDER_SIZE, RENDER_SIZE], format: DEPTH });
  const f = rt.frame();
  f.pass(
    { color: [{ target: color, clear: [0, 0, 0, 1] }], depth: { target: depth, clear: 0 } },
    (p) =>
      p.draw(
        doubles,
        { rows: [...rowsOf(ROW_A, 7), ...rowsOf(ROW_B, 3)], eye: FAR_AWAY },
        { indices: new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]), count: 12 },
      ),
  );
  await f.submit();
  return readBack(color, depth);
};

/** The render case's frames, each read back, or the error that stopped it: a frame that cannot
 *  be drawn is a verdict of the gate, not a crash of the page. */
async function renderFrames(
  programs: Programs,
  sceneCompare: CompareFunction,
  tier: 'webgpu' | 'webgl2',
): Promise<Record<FrameName, Readback>> {
  const attempt = async (frame: CaseFrame): Promise<Readback> => {
    try {
      const rt = await (tier === 'webgpu'
        ? (programRuntime ??= createDevice({ prefer: ['webgpu', 'webgl2'] }))
        : (glRuntime ??= createDevice({ prefer: ['webgl2'] })));
      if (rt.tier !== tier) throw new Error(`the runtime runs on ${rt.tier}, not ${tier}`);
      return await frame(rt, programs, sceneCompare);
    } catch (e) {
      return { error: message(e) };
    }
  };
  return {
    passes: await attempt(passesFrame),
    pulled: await attempt(pulledFrame),
    groups: await attempt(groupsFrame),
    groupedTexture: await attempt(groupedTextureFrame),
    doubles: await attempt(doublesFrame),
  };
}

// ─── the program cases ───────────────────────────────────────────────────────────────────────

/** One program case as the bundle carries it: its manifest, packed in Node. */
export interface ProgramCaseRun {
  readonly name: string;
  readonly case: ProgramCase;
  readonly manifest: Pack;
}

/** Bytes a texel of each format takes. */
const TEXEL_BYTES = { rgba8unorm: 4, rgba8uint: 4, r32float: 4, r32uint: 4, depth16unorm: 2 };

/** The texels of `t`, layer after layer, row after row, as its format's array. */
function texelsOf(t: ProgramTexture): ArrayBufferView {
  const [w, h, n] = t.size;
  const channels = t.format === 'rgba8unorm' || t.format === 'rgba8uint' ? 4 : 1;
  const out =
    t.format === 'r32float'
      ? new Float32Array(w * h * n)
      : t.format === 'r32uint'
        ? new Uint32Array(w * h * n)
        : t.format === 'depth16unorm'
          ? new Uint16Array(w * h * n)
          : new Uint8Array(w * h * n * 4);
  let k = 0;
  for (let z = 0; z < n; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let c = 0; c < channels; c++) out[k++] = texelOf(t.format, x, y, z, c);
  return out;
}

/** `t` on WebGPU, as the binding takes it: a sampled texture's view of its dimension. */
function gpuTextureOf(rt: Device, t: ProgramTexture): object {
  const device = rt.native as unknown as {
    createTexture(d: object): { createView(d: object): object };
    queue: {
      writeTexture(d: object, data: ArrayBufferView, l: object, s: readonly number[]): void;
    };
  };
  const texture = device.createTexture({
    size: [...t.size],
    dimension: t.dim === '3d' ? '3d' : '2d',
    format: t.format,
    usage: 0x4 | 0x2,
  });
  device.queue.writeTexture(
    { texture },
    texelsOf(t),
    { bytesPerRow: t.size[0] * TEXEL_BYTES[t.format], rowsPerImage: t.size[1] },
    [...t.size],
  );
  return texture.createView({ dimension: t.dim });
}

/** How `t`'s texels upload to WebGL2: its internal format, format and type. */
function glFormatOf(
  gl: WebGL2RenderingContext,
  f: ProgramTexture['format'],
): [number, number, number] {
  switch (f) {
    case 'rgba8unorm':
      return [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    case 'rgba8uint':
      return [gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE];
    case 'r32float':
      return [gl.R32F, gl.RED, gl.FLOAT];
    case 'r32uint':
      return [gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT];
    case 'depth16unorm':
      return [gl.DEPTH_COMPONENT16, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT];
  }
}

/** `t` on WebGL2: a `WebGLTexture` made for the target its dimension takes, as a host makes one. */
function glTextureOf(rt: Device, t: ProgramTexture): WebGLTexture {
  const gl = rt.native as WebGL2RenderingContext;
  const [w, h, n] = t.size;
  const [internal, format, type] = glFormatOf(gl, t.format);
  const data = texelsOf(t);
  const tex = gl.createTexture()!;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const target =
    t.dim === '2d-array'
      ? gl.TEXTURE_2D_ARRAY
      : t.dim === '3d'
        ? gl.TEXTURE_3D
        : t.dim === 'cube'
          ? gl.TEXTURE_CUBE_MAP
          : gl.TEXTURE_2D;
  gl.bindTexture(target, tex);
  if (t.dim === '2d') gl.texImage2D(target, 0, internal, w, h, 0, format, type, data);
  else if (t.dim === 'cube') {
    // One face a layer, in WebGPU's order of layers, which is GL's order of faces.
    const per = w * h * (t.format === 'rgba8unorm' || t.format === 'rgba8uint' ? 4 : 1);
    const all = data as Uint8Array;
    for (let i = 0; i < 6; i++)
      gl.texImage2D(
        gl.TEXTURE_CUBE_MAP_POSITIVE_X + i,
        0,
        internal,
        w,
        h,
        0,
        format,
        type,
        all.subarray(i * per, (i + 1) * per),
      );
  } else gl.texImage3D(target, 0, internal, w, h, n, 0, format, type, data);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(target, null);
  return tex;
}

/** A storage texture of the runtime, holding `t`'s texels. */
function storageTextureOf(rt: Device, t: ProgramTexture): Texture {
  const solid = t.dim === '3d';
  const tex = rt.texture({
    size: solid ? [...t.size] : [t.size[0], t.size[1]],
    dimension: solid ? '3d' : '2d',
    format: t.format,
    storage: true,
  });
  const data = texelsOf(t);
  if (rt.tier === 'webgpu') {
    const device = rt.native as unknown as {
      queue: {
        writeTexture(d: object, data: ArrayBufferView, l: object, s: readonly number[]): void;
      };
    };
    device.queue.writeTexture(
      { texture: tex.texture },
      data,
      { bytesPerRow: t.size[0] * TEXEL_BYTES[t.format], rowsPerImage: t.size[1] },
      [...t.size],
    );
  } else {
    const gl = rt.native as WebGL2RenderingContext;
    const [, format, type] = glFormatOf(gl, t.format);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const target = solid ? gl.TEXTURE_3D : gl.TEXTURE_2D;
    gl.bindTexture(target, tex.texture as WebGLTexture);
    if (solid) gl.texSubImage3D(target, 0, 0, 0, 0, ...t.size, format, type, data);
    else gl.texSubImage2D(target, 0, 0, 0, t.size[0], t.size[1], format, type, data);
    gl.bindTexture(target, null);
  }
  return tex;
}

/** One dispatch of a program case on `rt`: what it wrote, flattened (the storage array, then
 *  each storage texture's bytes), and the same read before the dispatch. */
async function programCaseOn(
  rt: Device,
  run: ProgramCaseRun,
): Promise<{ before: number[]; after: number[] }> {
  const c = run.case;
  const pipeline = await rt.load(run.manifest).compute(c.entry);
  const given: Record<string, unknown> = {};
  const storage: Texture[] = [];
  for (const [name, t] of Object.entries(c.textures)) {
    if (t.kind === 'storage') {
      const tex = storageTextureOf(rt, t);
      storage.push(tex);
      given[name] = tex;
    } else given[name] = rt.tier === 'webgpu' ? gpuTextureOf(rt, t) : glTextureOf(rt, t);
  }
  for (const [name, s] of Object.entries(c.samplers)) given[name] = rt.sampler(s);
  const out = c.out === undefined ? undefined : array(new Float32Array(c.out.length));
  if (c.out !== undefined) given[c.out.name] = out;
  const read = async (): Promise<number[]> => [
    ...(out === undefined ? [] : flat(await out.read())),
    ...(await Promise.all(storage.map((t) => t.read()))).flatMap((b) => [...b]),
  ];
  const before = await read();
  const frame = rt.frame();
  frame.dispatch(pipeline, given, c.workgroups);
  await frame.submit();
  return { before, after: await read() };
}

/** A program case on the program runtime of WebGPU, the reference, and of WebGL2. */
async function programCaseVerdict(run: ProgramCaseRun): Promise<EntryVerdict> {
  const base = { id: `program:${run.name}`, kind: 'compute' as const, name: run.case.entry };
  let want: number[];
  let changed: number;
  try {
    const r = await programCaseOn(
      await (programRuntime ??= createDevice({ prefer: ['webgpu', 'webgl2'] })),
      run,
    );
    want = r.after;
    changed = r.after.filter((v, i) => !Object.is(v, r.before[i])).length;
  } catch (e) {
    return { ...base, error: `webgpu: ${message(e)}`, tiers: [] };
  }
  const glProgram = run.manifest.gl?.computes?.[run.case.entry];
  if (glProgram !== undefined && 'none' in glProgram)
    return { ...base, changed, tiers: [{ tier: 'program webgl2', skipped: glProgram.none }] };
  try {
    const rt = await (glRuntime ??= createDevice({ prefer: ['webgl2'] }));
    const got = (await programCaseOn(rt, run)).after;
    return {
      ...base,
      changed,
      tiers: [{ tier: 'program webgl2', worst: worstOf(want, got), values: want.length }],
    };
  } catch (e) {
    return { ...base, changed, tiers: [{ tier: 'program webgl2', error: message(e) }] };
  }
}

async function verdictOf(c: EntryCase): Promise<EntryVerdict> {
  if (c.emptyBindings !== undefined) return emptyBindingsVerdict(c);
  const base = { id: c.id, kind: c.kind, name: c.name };
  if (c.kind === 'compute') {
    let want: number[];
    let changed: number;
    try {
      const run = await computeOn(c, 'webgpu');
      want = run.after;
      changed = run.after.filter((v, i) => !Object.is(v, run.before[i])).length;
    } catch (e) {
      return { ...base, error: `webgpu: ${message(e)}`, tiers: [] };
    }
    const tiers: TierVerdict[] = [];
    try {
      const got = await computeOnProgram(c);
      tiers.push({ tier: 'program', worst: worstOf(want, got), values: want.length });
    } catch (e) {
      tiers.push({ tier: 'program', error: message(e) });
    }
    // The program runtime of the WebGL2 tier runs the pass program the manifest carries.
    const glProgram = c.manifest.gl?.computes?.[c.name];
    if (glProgram !== undefined && 'none' in glProgram)
      tiers.push({ tier: 'program webgl2', skipped: glProgram.none });
    else
      try {
        const got = await computeOnProgramGl(c);
        tiers.push({ tier: 'program webgl2', worst: worstOf(want, got), values: want.length });
      } catch (e) {
        tiers.push({ tier: 'program webgl2', error: message(e) });
      }
    // WebGL2 runs the entry as the pass program of change 0054.
    if (c.noGl !== undefined) tiers.push({ tier: 'webgl2', skipped: c.noGl });
    else
      try {
        const got = (await computeOn(c, 'webgl2')).after;
        tiers.push({ tier: 'webgl2', worst: worstOf(want, got), values: want.length });
      } catch (e) {
        tiers.push({ tier: 'webgl2', error: message(e) });
      }
    if (c.noCpu !== undefined)
      return { ...base, changed, tiers: [...tiers, { tier: 'cpu', skipped: c.noCpu }] };
    try {
      const got = (await computeOn(c, 'cpu')).after;
      tiers.push({ tier: 'cpu', worst: worstOf(want, got), values: want.length });
    } catch (e) {
      tiers.push({ tier: 'cpu', error: message(e) });
    }
    return { ...base, changed, tiers };
  }
  let want: number[];
  try {
    want = await drawOn(c);
  } catch (e) {
    return { ...base, error: `webgpu: ${message(e)}`, tiers: [] };
  }
  const colours = new Set<number>();
  for (let i = 0; i < want.length; i += 4)
    colours.add((want[i]! << 16) | (want[i + 1]! << 8) | want[i + 2]!);
  const tiers: TierVerdict[] = [];
  for (const [tier, kind, no] of [
    ['webgl2', 'webgl2', c.noGl],
    ['cpu', '2d', c.noCpu],
  ] as const) {
    if (no !== undefined) {
      tiers.push({ tier, skipped: no });
      continue;
    }
    try {
      const got = await drawOn(c, kind);
      // In 8-bit steps: a channel's difference out of 255.
      const worst = Math.max(...want.map((w, i) => Math.abs(w - (got[i] ?? NaN))));
      tiers.push({ tier, worst, values: want.length });
    } catch (e) {
      tiers.push({ tier, error: message(e) });
    }
  }
  return { ...base, changed: colours.size, tiers };
}

/** Call every entry on every tier it has, and compare each with WebGPU; dispatch each program
 *  case on the program runtime of both tiers; then draw the render case's frames from
 *  `programs`, its manifests. */
export async function runEntries(
  cases: readonly EntryCase[],
  programs: Programs,
  programCases: readonly ProgramCaseRun[] = [],
  aliases: readonly AliasFixture[] = [],
  samplerCases: readonly SamplerPairRun[] = [],
  kernelModule?: KernelLengthModule,
  bareUniformRuns: readonly BareUniformRun[] = [],
): Promise<EntryReport> {
  // The instrument, FIRST: a comparison that cannot see one changed value is blind.
  const probe = [0.5, -1, 2, 3];
  const perturbedReported = worstOf(probe, [0.5, -1, 2.01, 3]) > 0;
  const verdicts: EntryVerdict[] = [];
  for (const c of cases) verdicts.push(await verdictOf(c));
  for (const c of programCases) verdicts.push(await programCaseVerdict(c));
  verdicts.push(...(await aliasVerdicts(aliases)));
  // The render case: right, and with a depth test the scene does not want ('less' where a
  // reversed projection needs 'greater'), which the gate must see differ.
  const render = {
    right: await renderFrames(programs, 'greater', 'webgpu'),
    wrong: await renderFrames(programs, 'less', 'webgpu'),
  };
  // The same frames on a runtime of the WebGL2 tier (change 0054), held to the same pictures.
  const glRender = {
    right: await renderFrames(programs, 'greater', 'webgl2'),
    wrong: await renderFrames(programs, 'less', 'webgl2'),
  };
  // And into a canvas: a runtime on the canvas's own WebGL2 context, its frame turned over onto
  // the screen, and its load the screen turned back.
  let glCanvas: Readback;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = RENDER_SIZE;
    canvas.height = RENDER_SIZE;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (gl === null) throw new Error('the canvas gave no WebGL2 context');
    glCanvas = await passes(await createDevice({ device: gl }), programs, 'greater', canvas);
  } catch (e) {
    glCanvas = { error: message(e) };
  }
  const samplers = await runSamplerPairs(samplerCases);
  if (kernelModule === undefined) throw new Error('the kernel-length gate module is missing');
  const kernelLengths = await runKernelLengths(kernelModule);
  const bareUniforms = await runBareUniforms(bareUniformRuns);
  return {
    perturbedReported,
    verdicts,
    render,
    glRender,
    glCanvas,
    samplers,
    kernelLengths,
    bareUniforms,
  };
}
