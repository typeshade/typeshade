import { checkDispatchSize } from './dispatch-size.js';
import { workgroupsOf } from './entry-checks.js';
import { describe } from '../../core/host-entry.js';
import { tentatively } from '../../core/resident/tentative.js';
import type { PackEntry } from '../../core/manifest-types.js';
import type { PackAtomicFallbackEntry } from '../../core/manifest/atomic-fallback-types.js';
import { RESOLVE_GROUPS, RESOLVE_WORKGROUP } from '../../core/passes/atomic-fallback/names.js';
import { bindLog, logPlanOf, refuseIndirect, workgroupSizeOf } from './atomic-log.js';
import type { RhiBuffer, RhiComputePass, RhiComputePipeline, RhiDevice } from '../../rhi/rhi.js';
import type { Bindings, ComputePipeline, PipelineShape, ProgramImpl } from '../program.js';
import { checkBindingSizes } from './binding-sizes.js';

function computePass(rhi: RhiDevice, target: object): { pass: RhiComputePass; end: boolean } {
  const pass = rhi.fromNative('compute-pass', target);
  if (pass !== undefined) return { pass, end: false };
  const encoder =
    'encoder' in target && 'pass' in target
      ? rhi.fromNative('encoder', (target as { encoder: object }).encoder)
      : 'beginComputePass' in target
        ? rhi.fromNative('encoder', target)
        : undefined;
  if (encoder !== undefined) return { pass: encoder.beginComputePass(), end: true };
  throw new TypeError(
    `dispatch() records into a GPUCommandEncoder, a GPUComputePassEncoder or a Frame; got ${describe(target)}.`,
  );
}

export class ComputePipelineImpl implements ComputePipeline {
  logPlan: PackAtomicFallbackEntry | undefined;
  resolver: ComputePipelineImpl | undefined;

  constructor(
    private readonly program: ProgramImpl,
    private readonly e: PackEntry,
    private readonly shape: PipelineShape,
    private readonly gpu: RhiComputePipeline,
    readonly workgroupShape: readonly [number, number, number],
  ) {}

  get entry(): string {
    return this.e.name;
  }

  get packEntry(): PackEntry {
    return this.e;
  }

  dispatch(
    target: object,
    bindings: Bindings,
    workgroups: number | readonly number[],
    host?: { readonly encoder: object },
  ): void {
    const rt = this.program.rt;
    const call = { verb: 'dispatch', host } as const;
    tentatively(() =>
      rt.recordingInto(target, () => this.#dispatch(target, bindings, workgroups), call),
    );
  }

  #dispatch(target: object, bindings: Bindings, workgroups: number | readonly number[]): void {
    const wg = workgroupsOf(this.e, workgroups);
    const rt = this.program.rt;
    checkBindingSizes(this.program, this.shape, this.e, bindings);
    checkDispatchSize(rt.limits, this.e, wg);
    const { pass, end } = computePass(rt.rhi, target);
    this.record(pass, bindings, wg);
    if (end) pass.end();
  }

  record(
    pass: RhiComputePass,
    bindings: Bindings,
    grid:
      readonly [number, number, number] | { readonly buffer: RhiBuffer; readonly offset: number },
  ): void {
    if (this.logPlan === undefined || this.resolver === undefined)
      return this.recordPlain(pass, bindings, grid);
    if ('buffer' in grid) refuseIndirect(this.e);
    const invocations = grid[0] * grid[1] * grid[2] * workgroupSizeOf(this.workgroupShape);
    const given = bindLog(this.program.rt, this.e, this.logPlan, invocations, bindings);
    this.recordPlain(pass, given, grid);
    this.resolver.recordPlain(pass, given, [RESOLVE_GROUPS, 1, 1]);
  }

  recordPlain(
    pass: RhiComputePass,
    bindings: Bindings,
    grid:
      readonly [number, number, number] | { readonly buffer: RhiBuffer; readonly offset: number },
  ): void {
    const groups = this.program.bindGroups(this.shape, this.e, bindings);
    pass.setPipeline(this.gpu);
    groups.forEach((g, i) => pass.setBindGroup(i, g));
    if ('buffer' in grid) pass.dispatchWorkgroupsIndirect(grid.buffer, grid.offset);
    else pass.dispatchWorkgroups(grid[0], grid[1], grid[2]);
  }
}

export async function withResolve(
  program: ProgramImpl,
  e: PackEntry,
  shape: PipelineShape,
  gpu: RhiComputePipeline,
  workgroupShape: readonly [number, number, number],
): Promise<ComputePipelineImpl> {
  const p = new ComputePipelineImpl(program, e, shape, gpu, workgroupShape);
  const plan = logPlanOf(program.manifest, e);
  if (plan === undefined) return p;
  const own = program.shapeOf([plan.resolve]);
  const resolve = await program.device.createComputePipeline({
    layouts: own.layouts,
    module: program.shaderModule(),
    entryPoint: plan.resolve.emitted,
  });
  p.logPlan = plan;
  p.resolver = new ComputePipelineImpl(program, plan.resolve, own, resolve, [
    RESOLVE_WORKGROUP,
    1,
    1,
  ]);
  return p;
}
