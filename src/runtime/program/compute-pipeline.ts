import { checkDispatchSize } from './dispatch-size.js';
import { workgroupsOf } from './entry-checks.js';
import { describe } from '../../core/host-entry.js';
import { tentatively } from '../../core/resident.js';
import type { PackEntry } from '../../core/manifest-types.js';
import type { RhiBuffer, RhiComputePass, RhiComputePipeline, RhiDevice } from '../../rhi/rhi.js';
import type { Bindings, ComputePipeline, PipelineShape, ProgramImpl } from '../program.js';

/** A compute pass the dispatch records into: the host's, or one it begins in the host's
 *  encoder, a frame's, or the encoder a frame hands it. */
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

  dispatch(
    target: object,
    bindings: Bindings,
    workgroups: number | readonly number[],
    host?: { readonly encoder: object },
  ): void {
    // A dispatch the checks refuse fixes no open element (change 0138, Amendment A12, D2).
    const rt = this.program.rt;
    const call = { verb: 'dispatch', host } as const;
    tentatively(() =>
      rt.recordingInto(target, () => this.#dispatch(target, bindings, workgroups), call),
    );
  }

  #dispatch(target: object, bindings: Bindings, workgroups: number | readonly number[]): void {
    const wg = workgroupsOf(this.e, workgroups);
    const rt = this.program.rt;
    this.program.checkBindingSizes(this.shape, this.e, bindings);
    checkDispatchSize(rt.limits, this.e, wg);
    const groups = this.program.bindGroups(this.shape, this.e, bindings);
    const { pass, end } = computePass(rt.rhi, target);
    pass.setPipeline(this.gpu);
    groups.forEach((g, i) => pass.setBindGroup(i, g));
    pass.dispatchWorkgroups(...wg);
    if (end) pass.end();
  }

  /**
   * Record one dispatch of the call layer's entry call into `pass` (change 0120, M4): the counts,
   * or the buffer that holds them and the byte offset they start at. The call layer has checked
   * the call and its counts with its own refusals (Rules 8.24 and 11.8), so this checks no size;
   * the console buffer is taken where the program records.
   */
  record(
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
