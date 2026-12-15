import type { RhiRenderPass } from '../../rhi/rhi.js';
import { indexLength, vertexLength, type IndirectGeometry } from '../geometry.js';
import { checkGlFirstVertex } from './geometry-limits.js';
import { indirectState, recordOffset, recordWords } from '../indirect-geometry.js';

function checkSpan(n: number, what: string, buffer: string, length: number | undefined): void {
  if (length !== undefined && n > length)
    throw new TypeError(`the record asks for ${n} ${what}, and the ${buffer} has ${length}.`);
}

export interface HostRecord {
  readonly words: readonly number[];
  readonly vertices: () => number | undefined;
  readonly indices: () => number | undefined;
}

function lengthOf(now: boolean, read: () => number | undefined): () => number | undefined {
  if (!now) return read;
  const length = read();
  return () => length;
}

export function readHostRecord(
  geometry: IndirectGeometry,
  vertexStride: number | undefined,
  taken: (buffer: unknown) => boolean,
): HostRecord {
  const at = recordOffset(geometry);
  const view = indirectState(geometry).view() as ArrayLike<number>;
  return {
    words: Array.from({ length: recordWords(geometry) }, (_, i) => view[at + i]!),
    vertices: lengthOf(taken(geometry.vertices), () => vertexLength(geometry, vertexStride)),
    indices: lengthOf(taken(geometry.indices), () => indexLength(geometry)),
  };
}

export function drawHostRecord(
  pass: RhiRenderPass,
  geometry: IndirectGeometry,
  record: HostRecord,
): void {
  const indexed = geometry.indices !== undefined;
  const { words } = record;
  const [count, instances, first] = [words[0]!, words[1]!, words[2]!];
  const baseVertex = indexed ? words[3]! | 0 : 0;
  const firstInstance = words[words.length - 1]!;
  if (indexed) {
    checkSpan(first + count, 'indices', 'index buffer', record.indices());
    pass.drawIndexed(count, instances, first, baseVertex, firstInstance);
  } else {
    checkGlFirstVertex(first);
    checkSpan(first + count, 'vertices', 'vertex buffer', record.vertices());
    pass.draw(count, instances, first, firstInstance);
  }
}
