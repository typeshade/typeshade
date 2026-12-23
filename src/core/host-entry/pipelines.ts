import type { ConsoleLog } from '../console.js';
import type { ComputeEntry, DrawBinding } from '../host-entry.js';
import type { GpuDevice, GpuPipeline, GpuShaderModule } from './gpu-types.js';

export const STAGE = { FRAGMENT: 2, COMPUTE: 4 } as const;

// Why: an 'auto' layout drops a binding that the optimizer removed, and the call still binds it.
export function pipelineLayout(
  d: GpuDevice,
  bindings: readonly DrawBinding[],
  log: ConsoleLog | undefined,
  visibility: number,
  dynamicUniforms = false,
): unknown {
  const groups = new Map<number, object[]>();
  const add = (g: number, entry: object): void => {
    let list = groups.get(g);
    if (list === undefined) groups.set(g, (list = []));
    list.push(entry);
  };
  for (const b of bindings) {
    const at = { binding: b.binding, visibility };
    if (b.space === 'texture')
      add(b.group, { ...at, texture: { sampleType: 'float', viewDimension: '2d' } });
    else if (b.space === 'storage-texture')
      add(b.group, { ...at, storageTexture: { ...b.storage!, viewDimension: '2d' } });
    else if (b.space === 'sampler') add(b.group, { ...at, sampler: { type: 'filtering' } });
    else if (b.space === 'uniform')
      add(b.group, { ...at, buffer: { type: 'uniform', hasDynamicOffset: dynamicUniforms } });
    else
      add(b.group, {
        ...at,
        buffer: { type: 'rw' in b && b.rw ? 'storage' : 'read-only-storage' },
      });
  }
  if (log !== undefined)
    add(log.group, { binding: log.binding, visibility, buffer: { type: 'storage' } });
  const last = Math.max(-1, ...groups.keys());
  return d.createPipelineLayout({
    bindGroupLayouts: Array.from({ length: last + 1 }, (_, g) =>
      d.createBindGroupLayout({ entries: groups.get(g) ?? [] }),
    ),
  });
}

const pipelines = new WeakMap<GpuDevice, Map<ComputeEntry, Promise<GpuPipeline>>>();
const modules = new WeakMap<
  GpuDevice,
  Map<string, Promise<{ module: GpuShaderModule; errors: string }>>
>();

export async function pipelineFor(d: GpuDevice, e: ComputeEntry): Promise<GpuPipeline> {
  const per = pipelines.get(d) ?? pipelines.set(d, new Map()).get(d)!;
  let p = per.get(e);
  if (p === undefined) {
    p = (async () => {
      let shared = modules.get(d);
      if (shared === undefined) modules.set(d, (shared = new Map()));
      let made = shared.get(e.wgsl);
      if (made === undefined) {
        made = (async () => {
          const module = d.createShaderModule({ code: e.wgsl });
          const { messages } = await module.getCompilationInfo();
          const errors = messages
            .filter((m) => m.type === 'error')
            .map((m) => `line ${m.lineNum}:${m.linePos} ${m.message}`);
          return { module, errors: errors.join('; ') };
        })();
        shared.set(e.wgsl, made);
      }
      const { module, errors } = await made;
      if (errors !== '') throw new Error(`${e.name}: WebGPU refused the module's WGSL: ${errors}`);
      const descriptor = {
        layout: pipelineLayout(d, e.bindings, e.log, STAGE.COMPUTE, true),
        compute: {
          module,
          entryPoint: e.entryPoint ?? e.fn,
          ...(e.constants === undefined ? {} : { constants: e.constants }),
        },
      };
      // Why: Chrome compiles a synchronous pipeline on its GPU main thread, which stops every tab.
      return d.createComputePipelineAsync !== undefined
        ? await d.createComputePipelineAsync(descriptor)
        : d.createComputePipeline(descriptor);
    })();
    per.set(e, p);
    p.catch(() => per.delete(e));
  }
  return p;
}
