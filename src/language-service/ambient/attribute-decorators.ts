import { ATTRIBUTE_DOCS } from '../docs.js';
import { docOf } from '../docs/doc-of.js';
import { attributeSee } from './reference-links.js';
import { renderTsDoc, type TsDocNamed } from './tsdoc.js';

const TARGET: TsDocNamed = { name: 'target', text: 'The declaration that the attribute marks.' };
const CONTEXT: TsDocNamed = {
  name: 'context',
  text: 'The decorator context that TypeScript passes. An author never writes it.',
};
const DECORATOR = 'The decorator to write before the declaration.';
const DECORATED = '(target: unknown, context?: unknown) => void';
const DECORATED_FUNCTION = '(target: Function, context?: unknown) => void';

function declare(
  name: string,
  signature: string,
  params: readonly TsDocNamed[],
  returns?: string,
): string {
  const doc = renderTsDoc({
    summary: docOf(ATTRIBUTE_DOCS, name),
    params,
    ...(returns === undefined ? {} : { returns }),
    see: attributeSee(name),
  });
  return `${doc}\ndeclare function ${name}${signature}`;
}

export const INPUT_DECORATORS_DTS = [
  declare(
    'builtin',
    `(name: string): ${DECORATED}`,
    [
      {
        name: 'name',
        text: 'The id of the built-in value, a string literal such as `"position"`.',
      },
    ],
    DECORATOR,
  ),
  declare(
    'location',
    `(n: number): ${DECORATED}`,
    [{ name: 'n', text: 'The location number.' }],
    DECORATOR,
  ),
  declare(
    'interpolate',
    `(type: string, sampling?: string): ${DECORATED}`,
    [
      {
        name: 'type',
        text: 'The interpolation type: `"perspective"`, `"linear"` or `"flat"`.',
      },
      {
        name: 'sampling',
        text: 'The sampling: `"center"`, `"centroid"`, `"sample"`, `"first"` or `"either"`.',
      },
    ],
    DECORATOR,
  ),
  declare('invariant', '(target: unknown, context?: unknown): void', [TARGET, CONTEXT]),
  declare(
    'blend_src',
    `(n: number): ${DECORATED}`,
    [{ name: 'n', text: 'The index of the source: `0` or `1`.' }],
    DECORATOR,
  ),
].join('\n');

export const STAGE_DECORATORS_DTS = [
  declare('vertex', '(target: Function, context?: unknown): void', [TARGET, CONTEXT]),
  declare('fragment', '(target: Function, context?: unknown): void', [TARGET, CONTEXT]),
  declare(
    'compute',
    `(workgroupSize: readonly number[]): ${DECORATED_FUNCTION}`,
    [
      {
        name: 'workgroupSize',
        text: 'The workgroup size: one to three extents, as in `[64]` or `[8, 8]`.',
      },
    ],
    DECORATOR,
  ),
  declare('compute', '(target: Function, context?: unknown): void', [TARGET, CONTEXT]),
  declare(
    'workgroup_size',
    `(size: readonly [x: number]): ${DECORATED_FUNCTION}`,
    [{ name: 'size', text: 'The extent of the workgroup, as in `[128]`.' }],
    DECORATOR,
  ),
].join('\n');

export const HOST_DECORATORS_DTS = declare('pure', '(target: Function, context?: unknown): void', [
  TARGET,
  CONTEXT,
]);
