import type { Expr, ModuleDecl, ShaderType } from '../../ir/index.js';
import { boolT, u32T } from '../../ir/types.js';
import { sourceSpanOf } from '../../ir/span.js';
import { mapModuleExprs } from '../../passes/opt/ir-transform.js';

type Binop = Extract<Expr, { op: 'binop' }>;

function asIntegers(e: Binop): Expr {
  const span = sourceSpanOf(e);
  const at = span === undefined ? {} : { span };
  if (e.type.kind !== 'vec') {
    const bits = (x: Expr): Expr => ({ op: 'call', type: u32T, fn: 'u32', args: [x] });
    const both: Expr = { op: 'binop', type: u32T, bop: e.bop, a: bits(e.a), b: bits(e.b) };
    const zero: Expr = { op: 'lit', type: u32T, value: 0 };
    return { op: 'compare', type: boolT, cop: '!=', a: both, b: zero, ...at };
  }
  const type: ShaderType = { ...e.type, elem: 'u32' };
  const bits = (x: Expr): Expr => ({ op: 'construct', type, args: [x] });
  const both: Expr = { op: 'binop', type, bop: e.bop, a: bits(e.a), b: bits(e.b) };
  return { op: 'construct', type: e.type, args: [both], ...at };
}

const holdsBools = (t: ShaderType): boolean =>
  t.kind === 'vec' ? t.elem === 'bool' : t.kind === 'scalar' && t.scalar === 'bool';

export const maskOperatorsAsIntegers = (m: ModuleDecl): ModuleDecl =>
  mapModuleExprs(m, (e) => (e.op === 'binop' && holdsBools(e.type) ? asIntegers(e) : e));
