import type { GlState } from './state.js';
import type { BaseVertexDraw, Rebased } from './rebased-indices.js';

export function drawWithBaseVertex(
  s: GlState,
  mode: number,
  instances: number,
  draw: BaseVertexDraw,
  rebased: Rebased | undefined,
): void {
  const gl = s.gl;
  if (rebased !== undefined) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rebased.native);
    gl.drawElementsInstanced(mode, rebased.count, rebased.type, 0, instances);
    return;
  }
  const width = draw.index.type === gl.UNSIGNED_INT ? 4 : 2;
  s.baseVertex!.drawElementsInstancedBaseVertexBaseInstanceWEBGL(
    mode,
    draw.count,
    draw.index.type,
    draw.first * width,
    instances,
    draw.baseVertex,
    0,
  );
}
