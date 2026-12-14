import type { FuncDecl } from '../nodes.js';
import type { WorkgroupShape } from './entry-and-directive.js';

/** The stage of a function declaration: `'vertex'`, `'fragment'` or `'compute'` for an
 *  entry point, `undefined` for a helper. It reads the structured `stage` field first and
 *  falls back to the `attrs` strings for a hand-built `FuncDecl` literal. Every stage
 *  decision in the package ({@link reflect}, the capability gate, GLSL entry
 *  classification, the roots of dead-function elimination) goes through this one
 *  function. */
export const stageOf = (
  f: Pick<FuncDecl, 'stage' | 'attrs'>,
): 'vertex' | 'fragment' | 'compute' | undefined =>
  f.stage ??
  (f.attrs?.some((a) => a.startsWith('@vertex'))
    ? 'vertex'
    : f.attrs?.some((a) => a.startsWith('@fragment'))
      ? 'fragment'
      : f.attrs?.some((a) => a.startsWith('@compute'))
        ? 'compute'
        : undefined);

/** The `x` workgroup size of a compute entry: the structured `workgroupSize` field first,
 *  then the `@workgroup_size(n)` attribute string; `undefined` when neither is present. A
 *  two- or three-dimensional workgroup has more invocations than this; read
 *  {@link workgroupShapeOf} for the grid. */
export const workgroupSizeOf = (
  f: Pick<FuncDecl, 'workgroupSize' | 'attrs'>,
): number | undefined => {
  if (f.workgroupSize !== undefined) return f.workgroupSize;
  const m = f.attrs?.map((a) => a.match(/@workgroup_size\((\d+)/)).find(Boolean);
  return m ? Number(m[1]) : undefined;
};

/** The workgroup shape of a compute entry: the structured `workgroupShape` field first, then
 *  `[workgroupSize, 1, 1]`, then the extents of the `@workgroup_size(x, y, z)` attribute
 *  string; `undefined` when none is present. Every consumer that sizes a grid (the CPU
 *  dispatch, {@link reflect}, a runner) reads this, so the three extents have one source. */
export const workgroupShapeOf = (
  f: Pick<FuncDecl, 'workgroupSize' | 'workgroupShape' | 'attrs'>,
): WorkgroupShape | undefined => {
  if (f.workgroupShape !== undefined) return f.workgroupShape;
  if (f.workgroupSize !== undefined) return [f.workgroupSize, 1, 1];
  const m = f.attrs
    ?.map((a) => a.match(/@workgroup_size\((\d+)(?:\s*,\s*(\d+))?(?:\s*,\s*(\d+))?\s*,?\s*\)/))
    .find(Boolean);
  return m ? [Number(m[1]), Number(m[2] ?? 1), Number(m[3] ?? 1)] : undefined;
};
