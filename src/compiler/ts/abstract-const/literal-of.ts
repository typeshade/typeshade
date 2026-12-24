import type { Expr } from '../../../core/ir/nodes.js';
import { f32T } from '../../../core/ir/types.js';
import { scalarBin } from '../../../core/scalar-arith.js';
import { nodeMark } from '../node-mark.js';
import {
  isTypedFloatLit,
  typedFloatLit,
  withWrittenValue,
  writtenValueOf,
} from '../typed-float-lit.js';
import type { AbstractConst } from './types.js';

const constantReads = nodeMark<AbstractConst>('constant read');

export function noteConstantRead(expr: Expr, info: AbstractConst): void {
  constantReads.put(expr, info);
}

const ARITHMETIC: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%']);

interface Folded {
  readonly value: number;
  readonly written: number;
  readonly typed: boolean;
}

function folded(e: Expr): Folded | undefined {
  const read = constantReads.of(e);
  if (read !== undefined) return { value: read.value, written: read.value, typed: false };
  if (e.op === 'lit') {
    if (typeof e.value !== 'number') return undefined;
    return { value: e.value, written: writtenValueOf(e, e.value), typed: isTypedFloatLit(e) };
  }
  if (e.op === 'unop') {
    const a = folded(e.a);
    return a === undefined ? undefined : { ...a, value: -a.value, written: -a.written };
  }
  if (e.op !== 'binop' || !ARITHMETIC.has(e.bop)) return undefined;
  const a = folded(e.a);
  const b = folded(e.b);
  if (a === undefined || b === undefined) return undefined;
  const typed = a.typed || b.typed;
  const held = typed ? Math.fround : Number;
  if ((e.bop === '/' || e.bop === '%') && held(b.value) === 0) return undefined;
  const value = held(scalarBin(e.bop, held(a.value), held(b.value)));
  const written = scalarBin(e.bop, a.written, b.written);
  return typed && !Number.isFinite(value) ? undefined : { value, written, typed };
}

function readsConstant(e: Expr): boolean {
  if (constantReads.of(e) !== undefined) return true;
  if (e.op === 'unop') return readsConstant(e.a);
  return e.op === 'binop' && (readsConstant(e.a) || readsConstant(e.b));
}

export function abstractLiteralOf(expr: Expr): Expr | undefined {
  const result = readsConstant(expr) ? folded(expr) : undefined;
  if (result === undefined) return undefined;
  const lit: Expr = { op: 'lit', type: f32T, value: result.value };
  return result.typed ? typedFloatLit(lit, result.written) : withWrittenValue(lit, result.written);
}
