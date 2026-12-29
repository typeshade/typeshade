import type { RhiBindLayoutEntry } from '../rhi.js';
import type { GL } from './types.js';
import type { Slot } from './pipeline.js';
import type { GlLayout } from './handles.js';

export function pipelineSlots(
  gl: GL,
  program: WebGLProgram,
  layouts: readonly GlLayout[],
): Slot[][] {
  const slots: Slot[][] = layouts.map(() => []);
  const sampled: { group: number; entry: RhiBindLayoutEntry; kind: 'texture' | 'data' }[] = [];
  let blocks = 0;
  gl.useProgram(program);
  layouts.forEach((layout, group) => {
    for (const e of layout.entries) {
      if ('buffer' in e && e.buffer.type === 'uniform') {
        const index = gl.getUniformBlockIndex(program, e.name ?? '');
        if (index === gl.INVALID_INDEX) continue;
        const minimum: unknown = gl.getActiveUniformBlockParameter(
          program,
          index,
          gl.UNIFORM_BLOCK_DATA_SIZE,
        );
        if (typeof minimum !== 'number' || !Number.isSafeInteger(minimum) || minimum < 1)
          throw new Error(
            `WebGL2 reports an invalid uniform block size for "${e.label ?? e.name ?? ''}".`,
          );
        const unit = blocks++;
        gl.uniformBlockBinding(program, index, unit);
        slots[group]!.push({ binding: e.binding, kind: 'block', unit, minimum });
      } else if ('texture' in e) sampled.push({ group, entry: e, kind: 'texture' });
      else if ('buffer' in e) sampled.push({ group, entry: e, kind: 'data' });
    }
  });
  sampled.forEach(({ group, entry, kind }, unit) => {
    gl.uniform1i(gl.getUniformLocation(program, entry.name ?? ''), unit);
    slots[group]!.push({
      binding: entry.binding,
      kind,
      unit,
      ...(kind === 'texture' && entry.samplerBinding !== undefined
        ? { sampler: entry.samplerBinding }
        : {}),
      ...('texture' in entry && entry.texture.viewDimension === '3d' ? { volume: true } : {}),
    });
  });
  gl.useProgram(null);
  return slots;
}
