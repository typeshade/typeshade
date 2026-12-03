import type { Expr, ShaderType, StructDecl } from '../ir/index.js';
import type { NumKind } from '../scalar-arith.js';

/** A value as the CPU backends ({@link compileModule} and {@link compileModuleJs})
 *  represent it: a plain JavaScript value, never a typed array or a GPU buffer. A scalar
 *  of any kind (f32, f64, i32, u32, bool) is a `number` or `boolean`, computed in double
 *  precision; {@link CpuPrecision} says how the arithmetic rounds. A vector or matrix is a
 *  flat `number[]`, mutable and shared by reference: a field write such as `p.x = …`
 *  inside a shader function changes the caller's array in place. A struct is a
 *  {@link CpuStruct}. This is the value type the functions of a {@link CpuModule} take
 *  and return, and the one its `setBinding` accepts.
 *
 *  Exported from `typeshade`.
 */
export type CpuValue = number | boolean | number[] | boolean[] | CpuStruct;

/** A struct value on the CPU: a plain object keyed by field name, holding one
 *  {@link CpuValue} per field. Calling a struct constructor in shader code
 *  (`MyStruct(a, b, …)`) produces one with its fields in declaration order; a struct-typed
 *  `var` starts as an empty object and gains fields as they are assigned. The type carries
 *  no struct identity of its own: the field set is whatever the declaring struct listed,
 *  and the caller checks it structurally.
 *
 *  Exported from `typeshade`.
 */
export interface CpuStruct {
  [k: string]: CpuValue;
}

export const FIELD_IDX: Record<string, number> = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };

export function isArr(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

export type ElemKind = NumKind | 'f64' | 'bool';

export type Builtin = (...args: CpuValue[]) => CpuValue;

export function isAggregateType(t: ShaderType): boolean {
  return (
    t.kind === 'vec' ||
    t.kind === 'vec64' ||
    t.kind === 'mat' ||
    t.kind === 'array' ||
    t.kind === 'struct'
  );
}

export function cloneValue(v: CpuValue): CpuValue {
  if (Array.isArray(v)) return v.map(cloneValue) as CpuValue;
  if (typeof v === 'object' && v !== null) {
    const out: Record<string, CpuValue> = {};
    for (const [k, x] of Object.entries(v as Record<string, CpuValue>)) out[k] = cloneValue(x);
    return out as CpuValue;
  }
  return v;
}

export function copiedParams(
  params: readonly { readonly type: ShaderType; readonly mode?: 'inout' }[],
  writesAnything: boolean,
): readonly boolean[] {
  return params.map((p) => writesAnything && p.mode !== 'inout' && isAggregateType(p.type));
}

export const inoutReturn: { values: readonly CpuValue[] } = { values: [] };

export const zeroLike = (v: CpuValue): CpuValue => (isArr(v) ? (v as number[]).map(() => 0) : 0);

export function zeroOf(
  type: ShaderType,
  structs?: ReadonlyMap<string, StructDecl>,
  overrides?: ReadonlyMap<string, CpuValue>,
): CpuValue {
  if (type.kind === 'vec') return new Array(type.n).fill(type.elem === 'bool' ? false : 0);
  if (type.kind === 'vec64') return new Array(type.n).fill(0);
  if (type.kind === 'mat') return new Array(type.cols * type.rows).fill(0);
  if (type.kind === 'struct') {
    const decl = structs?.get(type.name);
    if (decl === undefined) return {};
    const obj: Record<string, CpuValue> = {};
    for (const f of decl.fields) obj[f.name] = zeroOf(f.type, structs, overrides);
    return obj as CpuValue;
  }
  if (type.kind === 'array') {
    const overrideSize =
      type.sizeOverride === undefined ? undefined : overrides?.get(type.sizeOverride);
    const n = overrideSize ?? type.size ?? 0;
    if (
      typeof n !== 'number' ||
      !Number.isInteger(n) ||
      (type.sizeOverride !== undefined ? n < 1 : n < 0)
    ) {
      throw new RangeError(
        `typeshade/cpu: array-size override '${type.sizeOverride}' must be a positive integer; got ${String(n)}`,
      );
    }
    return Array.from({ length: n }, () => zeroOf(type.elem, structs, overrides)) as CpuValue;
  }
  if (type.kind === 'scalar' && type.scalar === 'bool') return false;
  return 0;
}

export function arrayLiteral(
  e: { readonly type: ShaderType; readonly args: readonly Expr[] },
  evalArg: (a: Expr) => CpuValue,
  ctx: {
    readonly structs?: ReadonlyMap<string, StructDecl>;
    readonly overrides?: ReadonlyMap<string, CpuValue>;
  },
): CpuValue {
  if (e.args.length === 0) return zeroOf(e.type, ctx.structs, ctx.overrides);
  // Why: each element stays intact, so array<vec2, N> is [[x, y], …].
  return e.args.map(evalArg) as CpuValue;
}
