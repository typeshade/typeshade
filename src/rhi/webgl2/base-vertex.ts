import type { GlState } from './state.js';
import { rebasedIndices, type BaseVertexDraw } from './rebased-indices.js';

export function drawWithBaseVertex(
  s: GlState,
  mode: number,
  instances: number,
  draw: BaseVertexDraw,
): void {
  const gl = s.gl;
  if (s.baseVertex !== null) {
    const width = draw.index.type === gl.UNSIGNED_INT ? 4 : 2;
    s.baseVertex.drawElementsInstancedBaseVertexBaseInstanceWEBGL(
      mode,
      draw.count,
      draw.index.type,
      draw.first * width,
      instances,
      draw.baseVertex,
      0,
    );
    return;
  }
  const rebased = rebasedIndices(s, draw);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rebased.native);
  gl.drawElementsInstanced(mode, rebased.count, rebased.type, 0, instances);
}
