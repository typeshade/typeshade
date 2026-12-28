import {
  gpuHandle,
  isBuffer,
  isGuard,
  packed,
  type GeneratedCpu,
  type GpuDevice,
} from '../../core/host-entry.js';
import type { Tier } from '../../core/tiers.js';
import type { RhiBuffer, RhiTexture } from '../../rhi/rhi.js';
import { readMapped, type MappableBuffer } from '../../core/gpu-readback.js';
import { checkRaised } from '../../core/check-message.js';
import { ERROR_SLOT } from './error-slot.js';
import type { PassTargets, RenderPass } from '../runtime.js';
import type { RuntimeImpl } from '../runtime.js';
import type { GlRuntimeImpl } from '../gl.js';
import { CallBuffer, type ProgramImpl, type RenderPipeline } from '../program.js';
import { slotOf } from '../../core/host-pack-binding.js';
import { refuseLostContext } from '../../core/gl-lost-context.js';
import type { FragmentEntry } from '../../core/fragment-entry.js';
import { loadGlsl } from '../../core/gl-source.js';
import type { Texture } from '../resources.js';
import { VERTEX, drawManifestOf } from './draw-manifest.js';
import {
  LINEAR_CLAMP,
  samplerOn,
  glImageTexture,
  wordsOf,
  webgpuRuntimeOf,
  glRuntimeOf,
  cpuRuntimeOf,
  type CompilationInfo,
  type DrawRuntime,
} from './draw-runtimes.js';
import type { Frame } from './draw-frame.js';

export interface Canvas {
  width: number;
  height: number;
  getContext(kind: string, options?: object): unknown;
}

export interface Painter {
  readonly tier: Tier;
  readonly onDevice?: true;
  readonly device?: object;
  prepare(e: FragmentEntry, cpu: GeneratedCpu): Promise<void>;
  paint(e: FragmentEntry, cpu: GeneratedCpu, f: Frame): Promise<void> | undefined;
}

function noTier(e: FragmentEntry, tier: string, why: string | undefined): TypeError {
  return new TypeError(
    `${e.name}(): this canvas draws on ${tier}, and ${e.name} is not supported yet on the ${tier} tier (Rule 8.24): ${why ?? 'unknown'}.`,
  );
}

const pipelines = new WeakMap<object, Map<FragmentEntry, Promise<RenderPipeline>>>();

async function pipelineOf(
  d: DrawRuntime,
  e: FragmentEntry,
  cpu: GeneratedCpu,
  format: string,
): Promise<RenderPipeline> {
  if (d.tier === 'webgl2' && e.gl !== undefined) await loadGlsl(e.gl.frag);
  if (d.tier === 'cpu') await cpu.load?.();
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
    targets: [
      d.tier === 'cpu' ? { format, writeMask: 0x7 } : format,
      ...(d.tier === 'webgl2' && e.errors !== undefined ? ['r32uint'] : []),
    ],
  });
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
    const gpuRuntime = d.tier === 'webgpu' ? (d.rt as RuntimeImpl) : undefined;
    let record: RhiBuffer | undefined;
    let raised: RhiBuffer | undefined;
    let errorTexture: Texture | undefined;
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
        else if (gpu !== undefined) {
          values[slotOf(b)] = gpuHandle(
            gpu as unknown as Parameters<typeof gpuHandle>[0],
            b,
            f,
            owned,
          );
        } else {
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
      if (e.errors !== undefined && gpuRuntime !== undefined) {
        record = gpuRuntime.pool.take(4, ['storage', 'copy-src', 'copy-dst']);
        rhi.writeBuffer(record, 0, new Uint32Array(1));
        values[ERROR_SLOT] = new CallBuffer(record, 4);
        raised = gpuRuntime.pool.take(4, ['map-read', 'copy-dst']);
      }
      if (e.errors !== undefined && d.tier === 'webgl2') {
        const gl = target as WebGL2RenderingContext;
        errorTexture = d.rt.texture({
          size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
          format: 'r32uint',
        });
      }
      const targets: PassTargets = {
        color: [
          { target, clear: [0, 0, 0, 1], load: 'clear', store: 'store' },
          ...(errorTexture !== undefined
            ? [
                {
                  target: errorTexture,
                  clear: [0, 0, 0, 0] as const,
                  load: 'clear' as const,
                  store: 'store' as const,
                },
              ]
            : []),
        ],
      };
      const drawn = (pass: RenderPass): void => pass.draw(pipeline, values, { count: 3 });
      let done: Promise<unknown>;
      if (d.tier === 'webgl2') done = d.rt.runPass(targets, drawn);
      else {
        const frame = d.rt.frame();
        frame.pass(targets, drawn);
        if (record !== undefined && raised !== undefined)
          (frame.encoder as { copyBufferToBuffer(...a: unknown[]): void }).copyBufferToBuffer(
            rhi.toNative(record),
            0,
            rhi.toNative(raised),
            0,
            4,
          );
        done = frame.submit();
      }
      if (raised !== undefined && gpuRuntime !== undefined) {
        const read = raised;
        const submitted = done;
        const checked = (async () => {
          await submitted;
          let word = 0;
          await readMapped(rhi.toNative(read) as MappableBuffer, (bytes) => {
            word = new Uint32Array(bytes)[0]!;
          });
          const failure = checkRaised(word, e.errors!.sites);
          if (failure !== undefined) throw failure;
        })();
        gpuRuntime.pool.release(Promise.allSettled([submitted, checked]));
        return checked;
      }
      if (errorTexture !== undefined) {
        const held = errorTexture;
        const submitted = done;
        return (async () => {
          try {
            await submitted;
            const words = new Uint32Array((await held.read()).slice().buffer);
            let word = 0;
            for (const w of words) if (w > word) word = w;
            const failure = checkRaised(word, e.errors!.sites);
            if (failure !== undefined) throw failure;
          } finally {
            held.destroy();
          }
        })();
      }
      if (d.tier !== 'webgpu') return done.then(() => undefined);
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

export function webgpuPainter(device: object, ctx: GpuCanvasContext): Painter {
  const nav = (globalThis as { navigator?: { gpu?: { getPreferredCanvasFormat(): string } } })
    .navigator;
  const format = nav?.gpu?.getPreferredCanvasFormat() ?? 'bgra8unorm';
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const rt = webgpuRuntimeOf(device);
  return programPainter({ tier: 'webgpu', rt }, ctx, format, () => undefined, '');
}

const maxDrawBuffers = (gl: WebGL2RenderingContext): number =>
  gl.getParameter(gl.MAX_DRAW_BUFFERS) as number;

function webgl2PainterOn(gl: WebGL2RenderingContext, rt: GlRuntimeImpl): Painter {
  return programPainter(
    { tier: 'webgl2', rt },
    gl,
    'rgba8unorm',
    (e) =>
      e.gl === undefined
        ? (e.noGl ?? 'unknown')
        : e.errors !== undefined && maxDrawBuffers(gl) < 2
          ? 'a run-time check needs a second draw buffer (change 0161)'
          : undefined,
    'WebGL2',
  );
}

export function webgl2Painter(gl: WebGL2RenderingContext): Painter {
  let runtime: GlRuntimeImpl | undefined;
  let painter: Painter | undefined;
  const prepare: Painter['prepare'] = async (e, cpu) => {
    const rt = await glRuntimeOf(gl, `${e.name}()`);
    if (rt !== runtime) {
      runtime = rt;
      painter = webgl2PainterOn(gl, rt);
    }
    await painter!.prepare(e, cpu);
  };
  return {
    tier: 'webgl2',
    prepare,
    async paint(e, cpu, f) {
      try {
        await prepare(e, cpu);
        await painter!.paint(e, cpu, f);
      } finally {
        refuseLostContext(gl, `${e.name}()`);
      }
    },
  };
}

export interface Ctx2d {
  createImageData(w: number, h: number): object;
  putImageData(img: object, x: number, y: number): void;
}

const contexts2d = new WeakMap<object, object>();

export async function cpuPainter(c2d: Ctx2d, canvas: Canvas): Promise<Painter> {
  const rt = await cpuRuntimeOf();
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

export interface GpuCanvasContext {
  configure(c: { device: unknown; format: string; alphaMode: 'opaque' }): void;
}
