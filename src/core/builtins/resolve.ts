// === A builtin call's result type, read off Tint's overload table (0017) ===
//
// The compiler used to type a math builtin's result by hand (`mathResultType`), a condition
// added per bug (#57's integer `dot`, #151's emulated-double reductions). For a SUPPORTED row
// the table says it instead: the call's argument types are matched against each row of the
// name, binding the row's type parameters, and the first row that takes them gives the result.
// The editor's declarations are generated from the same rows (`builtin-signatures.ts`), which is
// what makes the two halves one vocabulary rather than two copies of it (Rule 12.7).
//
// The forms `row-types.ts` reads are matched here: scalars and vectors, an atomic's location, a
// runtime-sized array, and the compare-exchange's result and no result at all; an emulated
// double, a matrix or a struct has no row form yet, and its caller keeps its own rule.
import { casResultT, typeKey, voidT, type ShaderType } from '../ir/types.js';
import { COREDEF } from './coredef.js';
import type { CoreDefRow } from './coredef-types.js';
import { claimOf, OVERLAID_COREDEF } from './overlay.js';
import {
  isTypeshadeScalar,
  namesOf,
  rowTypes,
  scalarDomain,
  type RowType,
  type TypeshadeScalar,
} from './row-types.js';

/** Every SUPPORTED builtin function row, by name. */
const SUPPORTED_ROWS: ReadonlyMap<string, readonly CoreDefRow[]> = (() => {
  const out = new Map<string, CoreDefRow[]>();
  for (const row of OVERLAID_COREDEF.rows) {
    if (row.kind !== 'fn' || claimOf(row, COREDEF.matchers)?.status !== 'SUPPORTED') continue;
    out.set(row.name, [...(out.get(row.name) ?? []), row]);
  }
  return out;
})();

/** The SUPPORTED rows of the builtin `name`, empty for a name the table does not type. */
export function supportedRows(name: string): readonly CoreDefRow[] {
  return SUPPORTED_ROWS.get(name) ?? [];
}

/** Bind `param` to `arg`, extending `bind`; false when the row does not take the argument. */
function bindParam(
  row: CoreDefRow,
  param: RowType,
  arg: ShaderType,
  bind: Record<string, string>,
): boolean {
  const bindOne = (name: string, value: string, admits: (v: string) => boolean): boolean => {
    // A matcher written as the type itself (`iu32`, the lane of a subgroup broadcast or
    // shuffle, change 0117) constrains the argument and binds nothing: no result names it.
    if (!(name in row.implicit))
      return (
        name === value ||
        (name in COREDEF.matchers &&
          (scalarDomain(name, COREDEF.matchers) as string[]).includes(value))
      );
    const seen = bind[name];
    if (seen !== undefined) return seen === value;
    if (!admits(value)) return false;
    bind[name] = value;
    return true;
  };
  const admitsScalar = (name: string) => (v: string) =>
    (scalarDomain(row.implicit[name] ?? '', COREDEF.matchers) as string[]).includes(v);
  switch (param.k) {
    case 'scalar':
      return arg.kind === 'scalar' && bindOne(param.s, arg.scalar, admitsScalar(param.s));
    case 'vec':
      return (
        arg.kind === 'vec' &&
        bindOne(
          param.n,
          String(arg.n),
          (v) => row.implicit[param.n] === 'num' && /^[234]$/.test(v),
        ) &&
        bindOne(param.s, arg.elem, admitsScalar(param.s))
      );
    case 'atomic':
      return arg.kind === 'atomic' && bindOne(param.s, arg.elem, admitsScalar(param.s));
    case 'runtimeArray':
      // `arrayLength`'s element is any type, and nothing it returns reads it.
      return (
        arg.kind === 'array' &&
        arg.size === undefined &&
        bindOne(param.s, typeKey(arg.elem), () => true)
      );
    default:
      return false;
  }
}

export function instantiateRowType(
  t: RowType,
  bind: Readonly<Record<string, string>>,
): ShaderType | undefined {
  if (t.k === 'void') return voidT;
  const s = (bind[t.s] ?? t.s) as TypeshadeScalar;
  if (!isTypeshadeScalar(s)) return undefined;
  if (t.k === 'scalar') return { kind: 'scalar', scalar: s };
  if (t.k === 'vec') return { kind: 'vec', n: Number(bind[t.n] ?? t.n) as 2 | 3 | 4, elem: s };
  if (t.k === 'casResult' && (s === 'u32' || s === 'i32')) return casResultT(s);
  if (t.k === 'atomic' && (s === 'u32' || s === 'i32')) return { kind: 'atomic', elem: s };
  if (t.k === 'runtimeArray' && isTypeshadeScalar(s)) {
    return { kind: 'array', elem: { kind: 'scalar', scalar: s } };
  }
  return undefined;
}

export interface ResolvedBuiltinRow {
  readonly row: CoreDefRow;
  readonly bind: Readonly<Record<string, string>>;
  readonly params: readonly ShaderType[];
  readonly ret: ShaderType | undefined;
}

export function resolveBuiltinRow(
  name: string,
  args: readonly ShaderType[],
): ResolvedBuiltinRow | undefined {
  for (const row of supportedRows(name)) {
    const types = rowTypes(row);
    if (types === undefined || types.params.length !== args.length) continue;
    const bind: Record<string, string> = {};
    if (types.params.every((p, i) => bindParam(row, p, args[i]!, bind))) {
      return {
        row,
        bind,
        params: types.params.map(
          (p, i) =>
            (p.k === 'atomic' || p.k === 'runtimeArray'
              ? undefined
              : instantiateRowType(p, bind)) ?? args[i]!,
        ),
        ret: instantiateRowType(types.ret, bind),
      };
    }
  }
  return undefined;
}

/**
 * The result type of the builtin `name` called with `args`, by the first SUPPORTED row that
 * takes them; undefined when no row does, or the name has none, and the caller's own rule
 * applies (an emulated double, a matrix).
 */
export function builtinResultType(
  name: string,
  args: readonly ShaderType[],
): ShaderType | undefined {
  return resolveBuiltinRow(name, args)?.ret;
}

export function admittedTypes(row: CoreDefRow): Readonly<Record<string, readonly string[]>> {
  return Object.fromEntries(
    Object.entries(row.implicit).map(([name, constraint]) => [
      name,
      constraint === 'num' ? ['2', '3', '4'] : scalarDomain(constraint, COREDEF.matchers),
    ]),
  );
}

export function firstAdmittedBind(row: CoreDefRow): Readonly<Record<string, string>> {
  const bind: Record<string, string> = Object.fromEntries(
    Object.entries(admittedTypes(row)).map(([name, admitted]) => [name, admitted[0] ?? 'f32']),
  );
  const types = rowTypes(row);
  for (const name of [...(types?.params ?? []), ...(types ? [types.ret] : [])].flatMap(namesOf)) {
    const domain = name in row.implicit ? [] : scalarDomain(name, COREDEF.matchers);
    if (!isTypeshadeScalar(name) && domain.length > 0) bind[name] = domain[0]!;
  }
  return bind;
}
