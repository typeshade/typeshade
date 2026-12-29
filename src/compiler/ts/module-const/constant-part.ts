// Implements: Rule 6.3 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';
import { isVec64, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { parseSwizzle } from '../swizzle.js';
import { foldConstNumber } from '../loop-bound/fold-const.js';

type ValueOf = (name: string) => Expr | undefined;

type VecType = Extract<ShaderType, { kind: 'vec' }>;

const elementOf = ({ elem }: VecType): ShaderType => ({ kind: 'scalar', scalar: elem });

const isVector = (type: ShaderType): boolean => type.kind === 'vec' || isVec64(type);

function doubleOf(value: Expr, index: number, valueOf: ValueOf): Expr | undefined {
  const written = writtenValue(value, valueOf);
  if (written.op !== 'construct' || written.args.some((a) => a.type.kind !== 'f64'))
    return undefined;
  return written.args.length === 1 ? written.args[0] : written.args[index];
}

function componentOf(value: Expr, index: number, valueOf: ValueOf): Expr | undefined {
  const { type } = value;
  if (!isVec64(type) && type.kind !== 'vec') return value;
  if (index >= type.n) return undefined;
  if (isVec64(type)) return doubleOf(value, index, valueOf);
  switch (value.op) {
    case 'constref': {
      const held = valueOf(value.name);
      return held === undefined ? undefined : componentOf(held, index, valueOf);
    }
    case 'unop': {
      const a = componentOf(value.a, index, valueOf);
      return a && { ...value, type: elementOf(type), a };
    }
    case 'binop': {
      if (value.a.type.kind === 'mat' || value.b.type.kind === 'mat') return undefined;
      const a = componentOf(value.a, index, valueOf);
      const b = componentOf(value.b, index, valueOf);
      return a && b && { ...value, type: elementOf(type), a, b };
    }
    case 'construct': {
      const [only] = value.args;
      if (value.args.length === 1 && only?.type.kind === 'scalar')
        return only.type.scalar === type.elem ? only : undefined;
      let at = 0;
      for (const arg of value.args) {
        const width = arg.type.kind === 'vec' ? arg.type.n : 1;
        if (index < at + width) {
          const part = componentOf(arg, index - at, valueOf);
          const holds = part?.type.kind === 'scalar' ? part.type.scalar : part?.type.kind;
          return holds === type.elem ? part : undefined;
        }
        at += width;
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

function writtenValue(value: Expr, valueOf: ValueOf): Expr {
  const held = value.op === 'constref' ? valueOf(value.name) : undefined;
  return held === undefined ? value : writtenValue(held, valueOf);
}

function swizzleOf(base: Expr, field: string, type: ShaderType, valueOf: ValueOf) {
  const read = parseSwizzle(base.type, field);
  if (!read.ok) return undefined;
  const parts = read.indexes.map((index) => componentOf(base, index, valueOf));
  if (parts.some((p) => p === undefined)) return undefined;
  return parts.length === 1
    ? parts[0]
    : ({ op: 'construct', type, args: parts as Expr[] } as const);
}

export function constantPart(
  read: Expr,
  scope: LoweringScope,
  valueExprs: ReadonlyMap<string, Expr>,
): Expr | undefined {
  if (read.op !== 'member' && read.op !== 'index') return undefined;
  const valueOf: ValueOf = (name) => valueExprs.get(name) ?? scope.resolveIr(name)?.valueExpr;
  const held = constantPart(read.base, scope, valueExprs) ?? read.base;
  const base = writtenValue(held, valueOf);
  if (read.op === 'index') {
    const at = foldConstNumber(read.idx, scope);
    if (at === undefined || !Number.isInteger(at) || at < 0) return undefined;
    if (isVector(base.type)) return componentOf(base, at, valueOf);
    const isWhole =
      base.op === 'construct' &&
      (base.type.kind === 'array' || base.args.every((a) => isVector(a.type)));
    return isWhole ? base.args[at] : undefined;
  }
  if (isVector(base.type)) return swizzleOf(base, read.field, read.type, valueOf);
  if (base.type.kind !== 'struct' || base.op !== 'construct') return undefined;
  const at = scope.structByName(base.type.name)?.fields.findIndex((f) => f.name === read.field);
  return at === undefined || at < 0 ? undefined : base.args[at];
}

export function isPartOfConstant(value: Expr, isConstant: (base: Expr) => boolean): boolean {
  if (value.op !== 'member' && value.op !== 'index') return false;
  const { base } = value;
  return (
    (base.type.kind === 'vec' || base.type.kind === 'mat') &&
    (value.op === 'member' || value.idx.op === 'lit') &&
    (isConstant(base) || isPartOfConstant(base, isConstant))
  );
}
