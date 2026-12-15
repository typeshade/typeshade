import type { RhiBuffer, RhiRenderPass } from '../../rhi/rhi.js';
import { residentState } from '../../core/resident.js';
import { indexLength, vertexLength, type IndirectGeometry } from '../geometry.js';
import { checkGlFirstVertex } from './geometry-limits.js';
import { indirectState, recordOffset, recordWords } from '../indirect-geometry.js';

function checkSpan(n: number, what: string, buffer: string, length: number | undefined): void {
  if (length !== undefined && n > length)
    throw new TypeError(`the record asks for ${n} ${what}, and the ${buffer} has ${length}.`);
}

export function readHostRecord(geometry: IndirectGeometry): readonly number[] {
  const at = recordOffset(geometry);
  const view = indirectState(geometry).view() as ArrayLike<number>;
  return Array.from({ length: recordWords(geometry) }, (_, i) => view[at + i]!);
}

export interface BoundLengths {
  readonly vertices: number | undefined;
  readonly indices: number | undefined;
}

export function boundLengths(
  geometry: IndirectGeometry,
  vertexStride: number | undefined,
  bound: { readonly vertices?: RhiBuffer | undefined; readonly indices?: RhiBuffer | undefined },
): BoundLengths {
  const stride = vertexStride === undefined || vertexStride === 0 ? undefined : vertexStride;
  return {
    vertices:
      residentState(geometry.vertices) !== undefined && bound.vertices !== undefined
        ? stride === undefined
          ? undefined
          : bound.vertices.size / stride
        : vertexLength(geometry, vertexStride),
    indices:
      residentState(geometry.indices) !== undefined && bound.indices !== undefined
        ? bound.indices.size / 4
        : indexLength(geometry),
  };
}

export function drawHostRecord(
  pass: RhiRenderPass,
  geometry: IndirectGeometry,
  words: readonly number[],
  lengths: BoundLengths,
): void {
  const indexed = geometry.indices !== undefined;
  const [count, instances, first] = [words[0]!, words[1]!, words[2]!];
  const baseVertex = indexed ? words[3]! | 0 : 0;
  const firstInstance = words[words.length - 1]!;
  if (indexed) {
    checkSpan(first + count, 'indices', 'index buffer', lengths.indices);
    pass.drawIndexed(count, instances, first, baseVertex, firstInstance);
  } else {
    checkGlFirstVertex(first);
    checkSpan(first + count, 'vertices', 'vertex buffer', lengths.vertices);
    pass.draw(count, instances, first, firstInstance);
  }
}
