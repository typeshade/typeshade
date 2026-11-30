// Implements: Rule 11.8 (docs/language-design.md; traced in reqs/).

import { CONSOLE_SLOT_NAMES } from './console-slot-names.js';
import type { ConsoleLog } from './console.js';
import {
  checkBindings,
  describe,
  flavored,
  gpuHandle,
  isBuffer,
  isGuard,
  packed,
  type Checked,
  type DrawBinding,
  type FragmentBinding,
  type GeneratedCpu,
  type GpuDevice,
  type Layout,
  type Sampling,
} from './host-entry.js';
import {
  PACK_SCHEMA,
  packLayout,
  type Pack,
  type PackBinding,
  type PackConsole,
  type PackEntry,
  type PackLayout,
} from './manifest-types.js';
import { VERSION } from './version.js';
import { fuseSlot } from './fuse-scope.js';
import { checkIncoming, type IncomingReads } from './host-failure.js';
import { defaultOwner, inferOwner, ownerOf, resourceOwner, type CallOwner } from './owner.js';
import { TIERS, type Tier } from './tiers.js';
import {
  decide,
  kernelQueue,
  layoutKind,
  residentState,
  tentatively,
  type ResidentArrayState,
} from './resident.js';
import { callSite, throwFailure } from './submission.js';
import type { RhiDevice, RhiTexture } from '../rhi/rhi.js';
import { CPU_PROGRAM, type CpuCode, type CpuIoField, type CpuProgram } from '../rhi/cpu-program.js';
import { GL_IMAGE, type GlImage } from './gl-image.js';
import { webgpuDevice } from '../rhi/webgpu.js';
import { cpuDevice } from '../rhi/cpu.js';
import { RuntimeImpl, type PassTargets, type RenderPass } from '../runtime/runtime.js';
import type { ProgramImpl, RenderPipeline } from '../runtime/program.js';
import type { Sampler } from '../runtime/resources.js';
import type { GlRuntimeImpl } from '../runtime/gl.js';

export interface FragmentEntry {
  readonly name: string;
  readonly fn: string;
  readonly entryPoint?: string;
  readonly wgsl: string;
  readonly wgslInteger?: string;
  readonly params: readonly string[];
  readonly out: string | null;
  readonly bindings: readonly FragmentBinding[];
  readonly gl?: {
    readonly frag: string;
    readonly blocks: Readonly<Record<string, string>>;
    readonly samplers: Readonly<Record<string, string | null>>;
  };
  readonly noGl?: string;
  readonly noCpu?: string;
  readonly console?: true;
  readonly log?: ConsoleLog;
}

interface Frame extends Checked {
  readonly owner: CallOwner;
  readonly bytes: Map<string, ArrayBuffer>;
  readonly residents: Map<string, ResidentArrayState>;
}

function frameOf(e: FragmentEntry, v: unknown, site?: string): Frame {
  const residents = new Map<string, ResidentArrayState>();
  let view = v;
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
    const o: Record<string, unknown> = { ...(v as Record<string, unknown>) };
    for (const b of e.bindings) {
      const s = residentState(o[b.name]);
      if (s === undefined) continue;
      if (s.destroyed)
        throw new TypeError('This Buffer was disposed; make a new one with array().');
      if (!isBuffer(b) || b.space !== 'storage' || b.layout.k !== 'a' || b.layout.n !== null)
        throw new TypeError(
          `${e.name}(): binding "${b.name}" (${b.s}) takes no Buffer: only a storage array with no size does.`,
        );
      const refusal = s.outside?.(`${e.name}(): binding "${b.name}"`);
      if (refusal !== undefined) throw refusal;
      decide(s, layoutKind(b.layout), `${e.name}(): binding "${b.name}"`, site);
      residents.set(b.name, s);
      o[b.name] = s.view();
    }
    view = o;
  }
  const checked = checkBindings(e, view, new Set(residents.keys()));
  const owner = inferOwner(
    `${e.name}()`,
    e.bindings.map((b) => [
      `binding "${b.name}"`,
      residents.has(b.name)
        ? ownerOf(residents.get(b.name)!)
        : resourceOwner(checked.values[b.name]),
    ]),
  );
  const frame: Frame = { ...checked, bytes: new Map(), residents, owner };
  for (const b of e.bindings) {
    if (!isBuffer(b) || residents.has(b.name)) continue;
    frame.bytes.set(b.name, packed(b, checked.values[b.name]));
  }
  return frame;
}

async function hostResidents(e: FragmentEntry, f: Frame): Promise<void> {
  for (const b of e.bindings) {
    const s = f.residents.get(b.name);
    if (s === undefined || !isBuffer(b)) continue;
    await s.sync();
    f.bytes.set(b.name, packed(b, s.host));
  }
}

interface Canvas {
  width: number;
  height: number;
  getContext(kind: string, options?: object): unknown;
}

function isCanvas(v: unknown): v is Canvas {
  const g = globalThis as unknown as Record<string, (abstract new () => unknown) | undefined>;
  return ['HTMLCanvasElement', 'OffscreenCanvas'].some(
    (k) => g[k] !== undefined && v instanceof g[k],
  );
}

interface Painter {
  readonly tier: Tier;
  readonly onDevice?: true;
  readonly device?: object;
  prepare(e: FragmentEntry, cpu: GeneratedCpu): Promise<void>;
  paint(e: FragmentEntry, cpu: GeneratedCpu, f: Frame): Promise<void> | undefined;
}

interface CanvasState {
  chain: Promise<unknown>;
  painter?: Promise<Painter>;
  owner?: CallOwner;
  tier?: Tier;
}

const canvases = new WeakMap<object, CanvasState>();

export function callDraw(
  cpu: GeneratedCpu,
  e: FragmentEntry,
  argc: number,
  target: unknown,
  bindings: unknown,
  reads?: IncomingReads,
): Promise<void> {
  fuseSlot.active?.refuse(`${e.name}()`, 'a draw');
  try {
    kernelQueue.submit();
    throwFailure();
    const empty = e.bindings.every(isGuard);
    if (argc !== 2 && !(empty && argc === 1))
      throw new TypeError(
        empty
          ? `${e.name}() takes 1 or 2 arguments, (target, bindings?); got ${argc}.`
          : `${e.name}() takes 2 arguments, (target, bindings); got ${argc}.`,
      );
    if (!isCanvas(target))
      throw new TypeError(
        `${e.name}(): "target" is an HTMLCanvasElement or an OffscreenCanvas; got ${describe(target)}.`,
      );
    const site = callSite(callDraw);
    const frame = tentatively(() =>
      frameOf(e, empty && bindings === undefined ? {} : bindings, site),
    );
    let state = canvases.get(target);
    if (state === undefined) canvases.set(target, (state = { chain: Promise.resolve() }));
    const s = state;
    const before = s.chain;
    const draw = (): Promise<void> =>
      before.then(async () => {
        checkIncoming(
          e.bindings.flatMap((b) => {
            const state = frame.residents.get(b.name);
            return state !== undefined && (reads === undefined || reads.includes(b.name))
              ? [state]
              : [];
          }),
        );
        if (s.painter === undefined || s.owner !== frame.owner) {
          s.owner = frame.owner;
          s.painter = painterFor(target, e, frame.owner, s.tier);
        }
        const painter = await s.painter;
        s.tier ??= painter.tier;
        const de =
          painter.onDevice === true ? flavored(e, frame.owner.fp64Flavor(painter.device)) : e;
        await painter.prepare(de, cpu);
        if (painter.onDevice !== true) await hostResidents(e, frame);
        await painter.paint(de, cpu, frame);
      });
    const run =
      frame.residents.size > 0 || frame.owner !== defaultOwner ? kernelQueue.run(draw) : draw();
    s.chain = run.catch(() => undefined);
    return run;
  } catch (err) {
    return Promise.reject(err);
  }
}

async function painterFor(
  canvas: Canvas,
  first: FragmentEntry,
  owner: CallOwner,
  fixedTier?: Tier,
): Promise<Painter> {
  const tiers = owner === defaultOwner ? TIERS : owner.tiers();
  if (fixedTier !== undefined && !tiers.includes(fixedTier))
    throw new TypeError(
      `${first.name}(): this canvas draws on ${fixedTier}, which ${owner.label} does not allow.`,
    );
  const allows = (tier: Tier): boolean =>
    tiers.includes(tier) && (fixedTier === undefined || fixedTier === tier);
  const d = allows('webgpu') ? await owner.device() : null;
  if (d !== null) {
    const ctx = canvas.getContext('webgpu') as GpuCanvasContext | null;
    if (ctx !== null) return webgpuPainter(d, ctx);
  }
  if (allows('webgl2') && first.gl !== undefined) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
    }) as object | null;
    if (gl !== null) return webgl2Painter(gl);
  }
  if (allows('cpu') && first.noCpu === undefined) {
    const c2d = canvas.getContext('2d', { alpha: false }) as Ctx2d | null;
    if (c2d !== null) return cpuPainter(c2d, canvas);
  }
  const gap = (t: string, r: string) => `not supported yet on the ${t} tier (Rule 8.24): ${r}`;
  const why = [
    d === null ? 'there is no WebGPU' : 'the canvas hands out no webgpu context',
    first.gl === undefined ? gap('WebGL2', first.noGl ?? 'unknown') : 'no webgl2 context',
    first.noCpu === undefined ? 'no 2d context' : gap('CPU', first.noCpu),
  ];
  throw new TypeError(`${first.name}(): nothing can draw it into this canvas: ${why.join('; ')}.`);
}

function noTier(e: FragmentEntry, tier: string, why: string | undefined): TypeError {
  return new TypeError(
    `${e.name}(): this canvas draws on ${tier}, and ${e.name} is not supported yet on the ${tier} tier (Rule 8.24): ${why ?? 'unknown'}.`,
  );
}

const VERTEX = 'typeshade_fullscreen_vertex';

const FULLSCREEN_WGSL = `@vertex fn ${VERTEX}(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FULLSCREEN_GLSL = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fullscreenCpu = (i: number): readonly number[] => [
  ((i << 1) & 2) * 2 - 1,
  (i & 2) * 2 - 1,
  0,
  1,
];

type DrawTier = Tier;

export const WORDS: PackLayout = {
  kind: 'array',
  length: null,
  stride: 4,
  element: { kind: 'scalar', type: 'u32' },
};

const DATA_FORMAT = { f32: 'r32float', i32: 'r32sint', u32: 'r32uint' } as const;

export function elemOf(l: Layout): 'f32' | 'i32' | 'u32' {
  while (l.k === 'a') l = l.e;
  const t = l.k === 's' || l.k === 'v' ? l.t : 'f32';
  return t === 'i32' || t === 'u32' ? t : 'f32';
}

const SUPPLIED = new Set(['_fp64', '_console']);

export const slotOf = (b: DrawBinding): string =>
  !isGuard(b) && SUPPLIED.has(b.name) ? `${b.name}$authored` : b.name;

export function packBindingOf(
  b: DrawBinding,
  glsl: string,
  stage: 'fragment' | 'compute' = 'fragment',
  name = slotOf(b),
): PackBinding {
  const at = {
    name,
    emitted: b.name,
    emittedGlsl: glsl,
    group: b.group,
    binding: b.binding,
    type: b.s,
    stages: [stage],
  };
  if (isBuffer(b))
    return b.space === 'uniform'
      ? { ...at, space: 'uniform', resource: { resourceKind: 'uniform-buffer' }, layout: WORDS }
      : {
          ...at,
          space: 'storage',
          access: b.rw === true ? 'read_write' : 'read',
          resource: { resourceKind: 'storage-buffer' },
          layout: WORDS,
          dataTexture: { format: DATA_FORMAT[elemOf(b.layout)], lanes: 1 },
        };
  if (b.space === 'sampler')
    return { ...at, space: 'handle', resource: { resourceKind: 'sampler' } };
  if (b.space === 'storage-texture')
    return {
      ...at,
      space: 'handle',
      resource: {
        resourceKind: 'storage-texture',
        storageFormat: b.storage!.format,
        storageAccess: b.storage!.access,
        textureDim: '2d',
      },
    };
  return {
    ...at,
    space: 'handle',
    resource: { resourceKind: 'texture', textureDim: '2d', sampleType: 'float' },
    ...(isGuard(b) ? { injected: true as const } : {}),
  };
}

function drawCpuProgram(e: FragmentEntry, cpu: GeneratedCpu): CpuProgram {
  const colour: CpuIoField = { name: e.out ?? 'colour', location: 0, width: 4 };
  const code = cpu as unknown as CpuCode;
  return {
    code: { F: { ...code.F, [VERTEX]: fullscreenCpu } as CpuCode['F'], $: code.$ },
    entries: {
      [VERTEX]: {
        fn: VERTEX,
        stage: 'vertex',
        params: [{ kind: 'field', field: { name: 'i', builtin: 'vertex_index' } }],
        out: { kind: 'field', field: { name: 'position', builtin: 'position', width: 4 } },
      },
      [e.entryPoint ?? e.fn]: {
        fn: e.fn,
        stage: 'fragment',
        params: e.params.map((builtin) => ({
          kind: 'field' as const,
          field: { name: builtin, builtin },
        })),
        out:
          e.out === null ? { kind: 'field', field: colour } : { kind: 'struct', fields: [colour] },
      },
    },
    bindings: e.bindings.filter(isBuffer).map((b) => ({
      name: b.name,
      group: b.group,
      binding: b.binding,
      layout: packLayout(b.layout),
      kind: b.space,
    })),
    workgroupZero: {},
  };
}

const drawManifests = new WeakMap<FragmentEntry, Map<DrawTier, Pack>>();

function drawManifestOf(e: FragmentEntry, cpu: GeneratedCpu, tier: DrawTier): Pack {
  let byTier = drawManifests.get(e);
  if (byTier === undefined) drawManifests.set(e, (byTier = new Map()));
  const hit = byTier.get(tier);
  if (hit !== undefined) return hit;
  // Why: the CPU backend binds buffers only, and an entry it draws reaches no texture (Rule 8.24).
  const bindings = e.bindings
    .filter((b) => tier !== 'cpu' || isBuffer(b))
    .map((b) => packBindingOf(b, b.glsl));
  const entry: PackEntry = {
    name: e.name,
    emitted: e.entryPoint ?? e.fn,
    stage: 'fragment',
    outputs: [{ name: e.out ?? 'colour', type: 'vec4<f32>', location: 0 }],
    bindings: bindings.map((b) => ({ name: b.name, writes: false })),
  };
  const vertex: PackEntry = { name: VERTEX, emitted: VERTEX, stage: 'vertex', bindings: [] };
  const wgsl = `${e.wgsl}\n${FULLSCREEN_WGSL}\n`;
  let console: PackConsole | undefined;
  if (tier === 'webgpu' && e.log !== undefined) {
    const slot: PackBinding = {
      ...CONSOLE_SLOT_NAMES,
      space: 'storage',
      group: e.log.group,
      binding: e.log.binding,
      access: 'read_write',
      type: 'array<u32>',
      stages: ['fragment'],
      resource: { resourceKind: 'storage-buffer' },
      injected: true,
    };
    console = { wgsl, log: e.log, bindings: [...bindings, slot] };
  }
  let gl: Pack['gl'];
  if (tier === 'webgl2' && e.gl !== undefined) {
    const blocks: Record<string, string> = {};
    const samplers: Record<string, string | null> = {};
    const data: string[] = [];
    for (const b of e.bindings)
      if (b.space === 'uniform') blocks[slotOf(b)] = e.gl.blocks[b.name] ?? b.name;
      else if (b.space === 'storage') data.push(slotOf(b));
      else if (b.space === 'texture') {
        const sampler = e.gl.samplers[b.name] ?? null;
        const paired = e.bindings.find((x) => x.name === sampler);
        samplers[slotOf(b)] = paired === undefined ? sampler : slotOf(paired);
      }
    gl = {
      vertices: { [VERTEX]: { vertex: FULLSCREEN_GLSL, blocks: {}, samplers: {} } },
      draws: {
        [e.name]: { fragment: e.gl.frag, blocks, samplers, ...(data.length > 0 ? { data } : {}) },
      },
    };
  }
  const m: Pack = {
    schema: PACK_SCHEMA,
    compiler: VERSION,
    wgsl,
    bindings,
    entries: [vertex, entry],
    structs: [],
    overrides: [],
    features: [],
    ...(console !== undefined ? { console } : {}),
    ...(gl !== undefined ? { gl } : {}),
  };
  if (tier === 'cpu') (m as { [CPU_PROGRAM]?: CpuProgram })[CPU_PROGRAM] = drawCpuProgram(e, cpu);
  byTier.set(tier, m);
  return m;
}

interface CompilationInfo {
  getCompilationInfo?(): Promise<{
    messages: readonly { type: string; lineNum: number; linePos: number; message: string }[];
  }>;
}

type DrawRuntime =
  | { readonly tier: 'webgpu' | 'cpu'; readonly rt: RuntimeImpl }
  | { readonly tier: 'webgl2'; readonly rt: GlRuntimeImpl };

const pipelines = new WeakMap<object, Map<FragmentEntry, Promise<RenderPipeline>>>();

async function pipelineOf(
  d: DrawRuntime,
  e: FragmentEntry,
  cpu: GeneratedCpu,
  format: string,
): Promise<RenderPipeline> {
  const program = d.rt.load(drawManifestOf(e, cpu, d.tier));
  if (d.tier === 'webgpu') {
    const module = (program as unknown as ProgramImpl).shaderModule();
    const info = d.rt.rhi.toNative(module) as CompilationInfo;
    const errors = ((await info.getCompilationInfo?.())?.messages ?? []).filter(
      (m) => m.type === 'error',
    );
    if (errors.length > 0)
      throw new Error(
        `${e.name}: WebGPU refused the module's WGSL: ${errors.map((m) => `line ${m.lineNum}:${m.linePos} ${m.message}`).join('; ')}`,
      );
  }
  return program.render({
    vertex: VERTEX,
    fragment: e.name,
    targets: [d.tier === 'cpu' ? { format, writeMask: 0x7 } : format],
  });
}

const LINEAR_CLAMP: Sampling = { filter: 'linear', address: 'clamp' };

const samplers = new WeakMap<object, Map<string, Sampler>>();
export function samplerOn(rt: RuntimeImpl | GlRuntimeImpl, s: Sampling): Sampler {
  let byKey = samplers.get(rt);
  if (byKey === undefined) samplers.set(rt, (byKey = new Map()));
  const key = `${s.filter}:${s.address}`;
  let sampler = byKey.get(key);
  if (sampler === undefined) byKey.set(key, (sampler = rt.sampler(s)));
  return sampler;
}

interface GlImageWrite extends GlImage {
  texSubImage2D(
    t: number,
    level: number,
    x: number,
    y: number,
    format: number,
    type: number,
    source: object,
  ): void;
}

export function glImageTexture(
  rhi: RhiDevice,
  img: { readonly source: object; readonly width: number; readonly height: number },
): RhiTexture {
  const texture = rhi.createTexture({
    size: [img.width, img.height, 1],
    format: 'rgba8unorm',
    usage: ['sampled', 'copy-dst'],
  });
  const gl = rhi.native as unknown as GlImageWrite;
  gl.activeTexture(GL_IMAGE.TEXTURE0);
  gl.bindTexture(GL_IMAGE.TEXTURE_2D, rhi.toNative(texture));
  gl.pixelStorei(GL_IMAGE.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(GL_IMAGE.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage2D(GL_IMAGE.TEXTURE_2D, 0, 0, 0, GL_IMAGE.RGBA, GL_IMAGE.UNSIGNED_BYTE, img.source);
  gl.bindTexture(GL_IMAGE.TEXTURE_2D, null);
  return texture;
}

function wordsOf(bytes: ArrayBuffer): Uint32Array {
  if (bytes.byteLength % 4 === 0) return new Uint32Array(bytes);
  const padded = new Uint8Array(Math.ceil(bytes.byteLength / 4) * 4);
  padded.set(new Uint8Array(bytes));
  return new Uint32Array(padded.buffer);
}

function programPainter(
  d: DrawRuntime,
  target: object,
  format: string,
  noTierWhy: (e: FragmentEntry) => string | undefined,
  tierName: string,
): Painter {
  const ready = new Map<FragmentEntry, RenderPipeline>();
  let per = pipelines.get(d.rt);
  if (per === undefined) pipelines.set(d.rt, (per = new Map()));
  const cache = per;
  const prepare = async (e: FragmentEntry, cpu: GeneratedCpu): Promise<void> => {
    if (noTierWhy(e) !== undefined) throw noTier(e, tierName, noTierWhy(e));
    if (ready.has(e)) return;
    let p = cache.get(e);
    if (p === undefined) {
      p = pipelineOf(d, e, cpu, format);
      cache.set(e, p);
      p.catch(() => cache.delete(e));
    }
    ready.set(e, await p);
  };
  const paint: Painter['paint'] = (e, _cpu, f) => {
    const pipeline = ready.get(e)!;
    const rhi = d.rt.rhi;
    const gpu = d.tier === 'webgpu' ? (rhi.native as unknown as GpuDevice) : undefined;
    const owned: { destroy(): void }[] = [];
    const textures: RhiTexture[] = [];
    const values: Record<string, unknown> = {};
    try {
      for (const b of e.bindings) {
        if (isGuard(b) || (d.tier === 'cpu' && !isBuffer(b))) continue;
        if (isBuffer(b)) {
          const resident = f.residents.get(b.name);
          values[slotOf(b)] =
            resident !== undefined && gpu !== undefined
              ? resident.bufferFor(gpu, b.layout, () => packed(b, resident.host), false)
              : wordsOf(f.bytes.get(b.name)!);
        } else if (b.space === 'sampler')
          values[slotOf(b)] = samplerOn(d.rt, f.samplers.get(b.name) ?? LINEAR_CLAMP);
        else if (gpu !== undefined)
          values[slotOf(b)] = gpuHandle(
            gpu as unknown as Parameters<typeof gpuHandle>[0],
            b,
            f,
            owned,
          );
        else {
          const img = f.images.get(b.name)!;
          if (img.view !== undefined)
            throw new TypeError(
              `${e.name}(): binding "${b.name}" is a Texture on the WebGPU device, which the WebGL2 tier does not read yet (Rule 8.24); pass an image source for a draw that may fall back.`,
            );
          const texture = glImageTexture(rhi, img);
          textures.push(texture);
          values[slotOf(b)] = rhi.toNative(texture);
        }
      }
      const targets: PassTargets = {
        color: [{ target, clear: [0, 0, 0, 1], load: 'clear', store: 'store' }],
      };
      const record = (pass: RenderPass): void => pass.draw(pipeline, values, { count: 3 });
      let done: Promise<unknown>;
      if (d.tier === 'webgl2') done = d.rt.runPass(targets, record);
      else {
        const frame = d.rt.frame();
        frame.pass(targets, record);
        done = frame.submit();
      }
      if (d.tier === 'cpu') return done.then(() => undefined);
      done.catch(() => undefined);
      return undefined;
    } finally {
      for (const o of owned) o.destroy();
      for (const t of textures) rhi.destroyTexture(t);
    }
  };
  return {
    tier: d.tier,
    ...(d.tier === 'webgpu' ? { onDevice: true as const, device: d.rt.rhi.native! } : {}),
    prepare,
    paint,
  };
}

const runtimes = new WeakMap<object, RuntimeImpl | Promise<GlRuntimeImpl>>();

const cpuTier: { runtime?: RuntimeImpl } = {};

export function webgpuRuntimeOf(device: object): RuntimeImpl {
  let rt = runtimes.get(device) as RuntimeImpl | undefined;
  if (rt === undefined)
    runtimes.set(device, (rt = new RuntimeImpl(webgpuDevice(device as never), {}, false)));
  return rt;
}

export function glRuntimeOf(gl: object): Promise<GlRuntimeImpl> {
  let rt = runtimes.get(gl) as Promise<GlRuntimeImpl> | undefined;
  if (rt === undefined) {
    rt = import('../runtime/gl.js').then(
      ({ GlRuntimeImpl }) => new GlRuntimeImpl(gl as WebGL2RenderingContext, false),
    );
    runtimes.set(gl, rt);
  }
  return rt;
}

export function cpuRuntimeOf(): RuntimeImpl {
  return (cpuTier.runtime ??= new RuntimeImpl(cpuDevice(), {}, true));
}

function webgpuPainter(device: object, ctx: GpuCanvasContext): Painter {
  const nav = (globalThis as { navigator?: { gpu?: { getPreferredCanvasFormat(): string } } })
    .navigator;
  const format = nav?.gpu?.getPreferredCanvasFormat() ?? 'bgra8unorm';
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const rt = webgpuRuntimeOf(device);
  return programPainter({ tier: 'webgpu', rt }, ctx, format, () => undefined, '');
}

async function webgl2Painter(gl: object): Promise<Painter> {
  return programPainter(
    { tier: 'webgl2', rt: await glRuntimeOf(gl) },
    gl,
    'rgba8unorm',
    (e) => (e.gl === undefined ? (e.noGl ?? 'unknown') : undefined),
    'WebGL2',
  );
}

interface Ctx2d {
  createImageData(w: number, h: number): object;
  putImageData(img: object, x: number, y: number): void;
}

const contexts2d = new WeakMap<object, object>();

function cpuPainter(c2d: Ctx2d, canvas: Canvas): Painter {
  const rt = cpuRuntimeOf();
  let context = contexts2d.get(c2d);
  if (context === undefined)
    contexts2d.set(
      c2d,
      (context = {
        canvas,
        createImageData: (w: number, h: number) => c2d.createImageData(w, h),
        putImageData: (img: object, x: number, y: number) => c2d.putImageData(img, x, y),
      }),
    );
  return programPainter({ tier: 'cpu', rt }, context, 'rgba8unorm', (e) => e.noCpu, 'the CPU');
}

interface GpuCanvasContext {
  configure(c: { device: unknown; format: string; alphaMode: 'opaque' }): void;
}
