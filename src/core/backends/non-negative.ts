import { castOf } from '../ir/cast-of.js';
import type { Expr } from '../ir/nodes.js';
import { constValue, type Env } from '../passes/const-value.js';

export interface SignFacts {
  readonly env: Env;
  readonly nonNegative: ReadonlySet<string>;
}

export function isAtom(e: Expr): boolean {
  switch (e.op) {
    case 'lit':
    case 'param':
    case 'varref':
    case 'constref':
      return true;
    case 'member':
      return isAtom(e.base);
    case 'index':
      return isAtom(e.base) && isAtom(e.idx);
    case 'unop':
      return isAtom(e.a);
    case 'construct':
      return e.args.every(isAtom);
    default:
      return false;
  }
}

function sameAtom(a: Expr, b: Expr): boolean {
  if (a.op === 'lit') return b.op === 'lit' && a.value === b.value;
  if (a.op === 'param' || a.op === 'varref' || a.op === 'constref')
    return b.op === a.op && a.name === b.name;
  if (a.op === 'member')
    return b.op === 'member' && a.field === b.field && sameAtom(a.base, b.base);
  if (a.op === 'index')
    return b.op === 'index' && sameAtom(a.base, b.base) && sameAtom(a.idx, b.idx);
  return false;
}

const NEVER_NEGATIVE: ReadonlySet<string> = new Set(
  'abs,distance,exp,exp2,fract,inverseSqrt,length,saturate,smoothstep,sqrt,step'.split(','),
);

export function isNonNegative(e: Expr, facts: SignFacts): boolean {
  const of = (x: Expr): boolean => isNonNegative(x, facts);
  if (constValue(e, facts.env)?.every((v) => v >= 0 && Number.isFinite(v))) return true;
  const elem = e.type.kind === 'scalar' ? e.type.scalar : e.type.kind === 'vec' ? e.type.elem : '';
  if (elem === 'u32' || elem === 'bool') return true;
  if (elem === 'i32' || e.type.kind === 'mat') return false;
  switch (e.op) {
    case 'varref':
      return facts.nonNegative.has(e.name);
    case 'member':
    case 'index':
      return e.base.type.kind === 'vec' && of(e.base);
    case 'construct':
      return e.args.every(of);
    case 'select':
      return of(e.ifTrue) && of(e.ifFalse);
    case 'binop':
      if (e.a.type.kind === 'mat' || e.b.type.kind === 'mat') return false;
      if (e.bop === '*' && sameAtom(e.a, e.b)) return true;
      return (e.bop === '+' || e.bop === '*' || e.bop === '/') && of(e.a) && of(e.b);
    case 'call': {
      if (e.declRef !== undefined) return false;
      const [a, b] = e.args;
      if (NEVER_NEGATIVE.has(e.fn)) return true;
      if (e.fn === 'dot') return sameAtom(a!, b!);
      if (e.fn === 'max') return of(a!) || of(b!);
      if (e.fn === 'min') return of(a!) && of(b!);
      if (e.fn === 'clamp') return of(b!) && of(e.args[2]!);
      if (e.fn === 'pow') return of(a!);
      return castOf(e) === 'f32' && of(a!);
    }
    default:
      return false;
  }
}
