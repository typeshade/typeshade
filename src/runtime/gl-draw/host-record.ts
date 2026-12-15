import type { RhiRenderPass } from '../../rhi/rhi.js';
import { indexLength, vertexLength, type IndirectGeometry } from '../geometry.js';
import { checkGlFirstVertex } from './geometry-limits.js';
import { indirectState, recordOffset, recordWords } from '../indirect-geometry.js';

function refuse(what: string, n: number): never {
  throw new TypeError(
    `not supported yet on the WebGL2 tier (Rule 11.11): the record gives a ${what} of ${n}.`,
  );
}

function checkSpan(n: number, what: string, buffer: string, length: number | undefined): void {
  if (length !== undefined && n > length)
    throw new TypeError(`the record asks for ${n} ${what}, and the ${buffer} has ${length}.`);
}

export function drawHostRecord(
  pass: RhiRenderPass,
  geometry: IndirectGeometry,
  vertexStride: number | undefined,
): void {
  const indexed = geometry.indices !== undefined;
  const words = recordWords(geometry);
  const record = indirectState(geometry).view() as ArrayLike<number>;
  const at = recordOffset(geometry);
  const [count, instances, first] = [record[at]!, record[at + 1]!, record[at + 2]!];
  const baseVertex = indexed ? record[at + 3]! | 0 : 0;
  const firstInstance = record[at + words - 1]!;
  if (firstInstance !== 0) refuse('first instance', firstInstance);
  if (baseVertex !== 0) refuse('base vertex', baseVertex);
  if (count === 0 || instances === 0) return;
  if (indexed) {
    checkSpan(first + count, 'indices', 'index buffer', indexLength(geometry));
    pass.drawIndexed(count, instances, first, 0, 0);
  } else {
    checkGlFirstVertex(first);
    checkSpan(first + count, 'vertices', 'vertex buffer', vertexLength(geometry, vertexStride));
    pass.draw(count, instances, first, 0);
  }
}
