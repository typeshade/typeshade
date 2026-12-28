import type { PackEntry } from '../../core/manifest-types.js';
import type { RhiComputePipeline } from '../../rhi/rhi.js';
import type { PipelineShape, ProgramImpl } from '../program.js';
import { readyToRecord } from '../runtime/console-reader.js';
import type { ComputePipelineImpl } from './compute-pipeline.js';

export const computeModule = {
  load: (): Promise<typeof import('./compute-pipeline.js')> => import('./compute-pipeline.js'),
};

export function computePipelineOf(
  program: ProgramImpl,
  e: PackEntry,
  shape: PipelineShape,
  gpu: Promise<RhiComputePipeline>,
  workgroupShape: readonly [number, number, number],
): Promise<ComputePipelineImpl> {
  return Promise.all([gpu, computeModule.load()]).then(async ([made, { withResolve }]) => {
    await readyToRecord(shape);
    return withResolve(program, e, shape, made, workgroupShape);
  });
}
