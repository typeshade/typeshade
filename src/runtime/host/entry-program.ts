import { kernelState } from '../../core/gl-default-state.js';
import {
  callCompute as queuedCall,
  entryPrograms,
  type EntryPrograms,
} from '../../core/host-compute.js';
import { cacheUnlessRejected } from '../program/rejection-free-cache.js';
import {
  boxed,
  fromCpu,
  gpuHandle,
  isBuffer,
  isGuard,
  packed,
  readInto,
  toCpu,
  type Checked,
  type ComputeEntry,
  type EntryBinding,
  type GeneratedCpu,
  type GpuDevice,
  type Workgroups,
} from '../../core/host-entry.js';
import {
  restorePendingClears,
  takePendingClears,
  type TakenClears,
} from '../../core/host-entry/pending-clears.js';
import { readMapped, type MappableBuffer } from '../../core/gpu-readback.js';
import { type Pack } from '../../core/manifest-types.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import type { IncomingReads } from '../../core/host-failure.js';
import {
  cpuRuntimeOf,
  glImageTexture,
  glRuntimeOf,
  samplerOn,
  webgpuRuntimeOf,
} from './draw-runtimes.js';
import { slotOf } from '../../core/host-pack-binding.js';
import { refuseTextureOfOtherDevice } from '../../core/device-mismatch.js';
import type { RhiBuffer, RhiShaderModule, RhiTexture } from '../../rhi/rhi.js';
import {
  CallBuffer,
  CallWords,
  ProgramImpl,
  type ComputePipelineImpl,
  type Program,
} from '../program.js';
import type { RuntimeImpl } from '../runtime.js';
import type { GlRuntimeImpl } from '../gl.js';
import { glHandles, callManifestOf } from './entry-manifest.js';
import { ERROR_SLOT } from './error-slot.js';
import { checkRaised } from '../../core/check-message.js';
import type { WithChecks } from '../../core/check-sites.js';

export function callCompute(
  cpu: GeneratedCpu,
  e: ComputeEntry,
  argc: number,
  bindings: unknown,
  workgroups: unknown,
  options?: unknown,
  reads?: IncomingReads,
): Promise<void> {
  entryPrograms.run ??= PROGRAMS;
  const called = queuedCall(cpu, e, argc, bindings, workgroups, options, reads);
  return called;
}

const programs = new WeakMap<object, WeakMap<Pack, ProgramImpl | Program>>();

const modules = new WeakMap<
  RuntimeImpl,
  Map<string, { module: RhiShaderModule; errors: Promise<string> }>
>();

interface CompilationInfo {
  getCompilationInfo?(): Promise<{
    messages: readonly { type: string; lineNum: number; linePos: number; message: string }[];
  }>;
}

function moduleOn(
  rt: RuntimeImpl,
  wgsl: string,
): { module: RhiShaderModule; errors: Promise<string> } {
  let byText = modules.get(rt);
  if (byText === undefined) modules.set(rt, (byText = new Map()));
  let made = byText.get(wgsl);
  if (made === undefined) {
    const module = rt.rhi.createShaderModule(wgsl);
    const info = rt.rhi.toNative(module) as CompilationInfo;
    const errors = (async () =>
      ((await info.getCompilationInfo?.())?.messages ?? [])
        .filter((m) => m.type === 'error')
        .map((m) => `line ${m.lineNum}:${m.linePos} ${m.message}`)
        .join('; '))();
    byText.set(wgsl, (made = { module, errors }));
  }
  return made;
}

function programOn(rt: RuntimeImpl, m: Pack, module?: RhiShaderModule): ProgramImpl {
  let byManifest = programs.get(rt);
  if (byManifest === undefined) programs.set(rt, (byManifest = new WeakMap()));
  let p = byManifest.get(m) as ProgramImpl | undefined;
  if (p === undefined)
    byManifest.set(m, (p = new ProgramImpl(rt, m, m.console !== undefined, module)));
  return p;
}

const pipelines = new WeakMap<object, WeakMap<ComputeEntry, Promise<ComputePipelineImpl>>>();

function pipelineOn(
  rt: RuntimeImpl,
  e: ComputeEntry,
  make: () => Promise<ComputePipelineImpl>,
): Promise<ComputePipelineImpl> {
  let byEntry = pipelines.get(rt);
  if (byEntry === undefined) pipelines.set(rt, (byEntry = new WeakMap()));
  return byEntry.get(e) ?? cacheUnlessRejected(byEntry, e, make());
}

function gpuPipeline(rt: RuntimeImpl, e: ComputeEntry): Promise<ComputePipelineImpl> {
  return pipelineOn(rt, e, async () => {
    const m = callManifestOf(e, 'webgpu');
    const { module, errors } = moduleOn(rt, e.wgsl);
    const refused = await errors;
    if (refused !== '') throw new Error(`${e.name}: WebGPU refused the module's WGSL: ${refused}`);
    return programOn(rt, m, module).callPipeline(e.name, e.constants);
  });
}

const PROGRAMS: EntryPrograms = { gpu: onGpuProgram, gl: onGlProgram, cpu: onCpuProgram };

function readBack(b: EntryBinding, dv: DataView, values: Record<string, unknown>): void {
  if (boxed(b))
    (values[b.name] as { [i: number]: number })[0] = readInto(dv, 0, b.layout, undefined) as number;
  else readInto(dv, 0, b.layout, values[b.name]);
}

async function onGpuProgram(
  d: GpuDevice,
  e: ComputeEntry & WithChecks,
  checked: Checked,
  wg: Workgroups,
): Promise<void> {
  const rt = webgpuRuntimeOf(d);
  const pipeline = await gpuPipeline(rt, e);
  const rhi = rt.rhi;
  const owned: { destroy(): void }[] = [];
  const values: Record<string, unknown> = {};
  const written: { b: EntryBinding; buffer: RhiBuffer; size: number }[] = [];
  let staged: { b: EntryBinding; staging: RhiBuffer; size: number }[];
  let printed: (() => Promise<unknown>) | undefined;
  let raised: RhiBuffer | undefined;
  let pendingRecord: RhiBuffer | undefined;
  const clears: TakenClears = [];
  let done: Promise<void>;
  let error: Promise<string | null>;
  const encoder = rhi.createCommandEncoder();
  rhi.pushValidationScope();
  try {
    for (const b of e.bindings) {
      if (isGuard(b)) continue;
      if (!isBuffer(b)) {
        refuseTextureOfOtherDevice(
          `${e.name}(): binding "${b.name}"`,
          checked.images.get(b.name)?.source,
          d,
        );
        values[slotOf(b)] = gpuHandle(
          d as unknown as Parameters<typeof gpuHandle>[0],
          b,
          checked,
          owned,
        );
        continue;
      }
      const resident = checked.onDevice?.get(b.name);
      if (resident !== undefined) {
        values[slotOf(b)] = resident;
        continue;
      }
      const bytes = packed(b, checked.values[b.name]);
      const buffer = rt.pool.take(
        bytes.byteLength,
        b.space === 'uniform' ? ['uniform', 'copy-dst'] : ['storage', 'copy-src', 'copy-dst'],
      );
      rhi.writeBuffer(buffer, 0, bytes);
      values[slotOf(b)] = new CallBuffer(buffer, bytes.byteLength);
      if (b.space === 'storage' && b.writes) written.push({ b, buffer, size: bytes.byteLength });
    }
    if (e.errors !== undefined) {
      const record = rt.pool.take(4, ['storage', 'copy-src', 'copy-dst']);
      rhi.writeBuffer(record, 0, new Uint32Array(1));
      values[ERROR_SLOT] = new CallBuffer(record, 4);
      raised = rt.pool.take(4, ['map-read', 'copy-dst']);
      pendingRecord = record;
    }
    const native = rhi.toNative(encoder) as { clearBuffer?(b: object): void };
    takePendingClears(
      [...(checked.onDevice?.values() ?? []), ...('buffer' in wg ? [wg.buffer] : [])],
      clears,
      (buffer, size) =>
        native.clearBuffer !== undefined
          ? native.clearBuffer(buffer)
          : rhi.writeBuffer(buffer as never, 0, new ArrayBuffer(size)),
    );
    const pass = encoder.beginComputePass();
    pipeline.record(
      pass,
      values,
      'buffer' in wg ? { buffer: wg.buffer as unknown as RhiBuffer, offset: wg.offset } : wg,
    );
    pass.end();
    if (raised !== undefined) encoder.copyBufferToBuffer(pendingRecord!, 0, raised, 0, 4);
    staged = written.map((w) => {
      const staging = rt.pool.take(w.size, ['map-read', 'copy-dst']);
      encoder.copyBufferToBuffer(w.buffer, 0, staging, 0, w.size);
      return { b: w.b, staging, size: w.size };
    });
    printed = rt.takeConsole(encoder);
    done = rhi.submit([encoder]);
    clears.length = 0;
    error = rhi.popValidationScope();
  } catch (err) {
    rt.takeConsole(encoder);
    void rhi.popValidationScope().catch(() => undefined);
    rt.pool.release(Promise.resolve());
    for (const o of owned) o.destroy();
    restorePendingClears(clears);
    throw err;
  }
  const read = (async () => {
    const refused = await error;
    if (refused !== null) throw new Error(`${e.name}(): WebGPU refused the call: ${refused}`);
    if (raised !== undefined) {
      let word = 0;
      await readMapped(rhi.toNative(raised) as MappableBuffer, (bytes) => {
        word = new Uint32Array(bytes)[0]!;
      });
      const failure = checkRaised(word, e.errors!.sites);
      if (failure !== undefined) throw failure;
    }
    for (const { b, staging, size } of staged) {
      await readMapped(rhi.toNative(staging) as MappableBuffer, (bytes) =>
        readBack(b, new DataView(bytes, 0, size), checked.values),
      );
    }
    await printed?.();
  })();
  rt.pool.release(Promise.allSettled([done, read]));
  try {
    await read;
  } finally {
    for (const o of owned) o.destroy();
  }
}

const ENTRY_SAMPLER_UNITS = 8;

async function onGlProgram(
  gl: WebGL2RenderingContext,
  e: ComputeEntry,
  checked: Checked,
  wg: readonly [number, number, number],
): Promise<void> {
  const rt: GlRuntimeImpl = await glRuntimeOf(gl);
  const m = callManifestOf(e, 'webgl2');
  let byManifest = programs.get(rt);
  if (byManifest === undefined) programs.set(rt, (byManifest = new WeakMap()));
  let program = byManifest.get(m) as Program | undefined;
  if (program === undefined) byManifest.set(m, (program = rt.load(m)));
  const pipeline = await program.compute(e.name);
  kernelState(gl, ENTRY_SAMPLER_UNITS);
  const handles = glHandles(e);
  const values: Record<string, unknown> = {};
  const words = new Map<EntryBinding, Uint32Array>();
  const textures: RhiTexture[] = [];
  try {
    for (const b of e.bindings) {
      if (isGuard(b)) continue;
      if (isBuffer(b)) {
        if (b.space === 'uniform') values[b.name] = checked.values[b.name];
        else {
          const w = new Uint32Array(packed(b, checked.values[b.name]));
          words.set(b, w);
          values[b.name] = new CallWords(w);
        }
        continue;
      }
      if (!handles.has(b.name)) continue;
      if (b.space === 'sampler') {
        values[b.name] = samplerOn(rt, checked.samplers.get(b.name)!);
        continue;
      }
      const img = checked.images.get(b.name)!;
      if (img.view !== undefined)
        throw new TypeError(
          `${e.name}(): binding "${b.name}" is a Texture on the WebGPU device, which the WebGL2 tier does not read yet (Rule 8.24); pass an image source for a call that may fall back.`,
        );
      const texture = glImageTexture(rt.rhi, img);
      textures.push(texture);
      values[b.name] = rt.rhi.toNative(texture);
    }
    await rt.runFrame((frame) => frame.dispatch(pipeline, values, wg));
  } finally {
    for (const t of textures) rt.rhi.destroyTexture(t);
  }
  for (const [b, w] of words)
    if (b.writes) readBack(b, new DataView(w.buffer, w.byteOffset, w.byteLength), checked.values);
}

async function onCpuProgram(
  cpu: GeneratedCpu,
  e: ComputeEntry,
  values: Record<string, unknown>,
  wg: readonly [number, number, number],
): Promise<void> {
  const rt = await cpuRuntimeOf();
  const { holdValue } = await import('../../rhi/cpu.js');
  const pipeline = await pipelineOn(rt, e, () =>
    programOn(rt, callManifestOf(e, 'cpu', cpu)).callPipeline(e.name),
  );
  const held: { b: EntryBinding; buffer: RhiBuffer; slot: { value: unknown } }[] = [];
  const bound: Record<string, unknown> = {};
  for (const b of e.bindings) {
    if (!isBuffer(b)) continue;
    const buffer = rt.pool.take(16, [b.space, 'copy-dst']);
    const slot = { value: toCpu(b.layout, values[b.name], boxed(b)) as unknown };
    holdValue(buffer, slot);
    held.push({ b, buffer, slot });
    bound[slotOf(b)] = new CallBuffer(buffer);
  }
  let done: Promise<void>;
  try {
    const encoder = rt.rhi.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pipeline.record(pass, bound, wg);
    pass.end();
    done = rt.rhi.submit([encoder]);
  } catch (err) {
    done = Promise.reject(err as Error);
  }
  const unhold = (): void => held.forEach((h) => holdValue(h.buffer, undefined));
  const settled = done.then(unhold, (err: unknown) => {
    unhold();
    throw err;
  });
  rt.pool.release(settled);
  await settled;
  for (const { b, slot } of held)
    if (b.writes) fromCpu(b.layout, slot.value as CpuValue, values[b.name], boxed(b));
}
