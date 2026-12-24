// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { scalarBin } from '../../../core/scalar-arith.js';
import { abstractLiteralOf } from '../abstract-const/literal-of.js';
import type { LoweringScope } from '../context.js';
import { foldNumericLit } from '../fold-numeric-lit.js';
import { typedFloatLit, writtenValueOf } from '../typed-float-lit.js';
import { BUILTINS } from '../../../core/cpu-runtime.js';
import { isConstEvaluableMathFn } from '../math-alias.js';
import { foldConstNumber } from './fold-const.js';
import { castOf } from '../../../core/ir/cast-of.js';
import { writtenNumber } from '../settled-written.js';

export interface OneNumber {
  readonly held: number;
  readonly written: number;
}

interface Reading extends OneNumber {
  readonly settled?: Expr | undefined;
}

const isF32 = (type: ShaderType): boolean => typeKey(type) === 'f32';
const isFloat = (type: ShaderType): boolean => isF32(type) || typeKey(type) === 'f64';

const roundedAs = (type: ShaderType, value: number): number =>
  isF32(type) ? Math.fround(value) : value;

const literal = (e: Expr, value: number): Expr => ({ op: 'lit', type: e.type, value });

const operand = (e: Expr, value: number): Expr => typedFloatLit(literal(e, value), value);

function readingOf(
  type: ShaderType,
  held: number | undefined,
  written = held,
): Reading | undefined {
  if (held === undefined || written === undefined) return undefined;
  const rounded = roundedAs(type, held);
  return { held: rounded, written: isFloat(type) ? written : rounded };
}

function literalReading(e: Expr): Reading | undefined {
  if (e.op !== 'lit' || typeof e.value !== 'number') return undefined;
  return { ...readingOf(e.type, e.value, writtenValueOf(e, e.value))!, settled: e };
}

function settledBinop(e: Expr, a: Reading, b: Reading): Expr | undefined {
  if (e.op !== 'binop' || a.settled === undefined || b.settled === undefined) return undefined;
  const lit = foldNumericLit({ ...e, a: a.settled, b: b.settled });
  const isHeld = lit.op === 'lit' && Number.isFinite(Math.fround(lit.value as number));
  return isHeld ? lit : undefined;
}

function binopReading(e: Expr & { op: 'binop' }, scope: LoweringScope): Reading | undefined {
  const [a, b] = [read(e.a, scope), read(e.b, scope)];
  if (a === undefined || b === undefined) return undefined;
  const over = (x: number, y: number): number | undefined =>
    foldConstNumber({ ...e, a: operand(e.a, x), b: operand(e.b, y) }, scope);
  const written = over(a.written, b.written);
  if (!isF32(e.type)) return readingOf(e.type, over(a.held, b.held), written);
  const settled = settledBinop(e, a, b);
  if (settled !== undefined) return { ...literalReading(settled)!, written: written!, settled };
  return readingOf(
    e.type,
    scalarBin(e.bop, a.held, b.held),
    scalarBin(e.bop, a.written, b.written),
  );
}

function overInfinity(fn: string, values: readonly number[]): number | undefined {
  const value = isConstEvaluableMathFn(fn) ? BUILTINS[fn]?.(...values) : undefined;
  return typeof value === 'number' ? value : undefined;
}

function callReading(e: Expr & { op: 'call' }, scope: LoweringScope): Reading | undefined {
  const args = e.args.map((a) => read(a, scope));
  if (args.length === 0 || !args.every((a) => a !== undefined)) return undefined;
  const cast = castOf(e);
  if (cast === 'f32') return readingOf(e.type, args[0]!.held, Math.fround(args[0]!.written));
  if (cast === 'f64') return readingOf(e.type, args[0]!.held, args[0]!.written);
  const over = (value: (a: Reading) => number): number | undefined => {
    const values = args.map((a) => value(a!));
    if (isF32(e.type) && !values.every(Number.isFinite)) return overInfinity(e.fn, values);
    return foldConstNumber({ ...e, args: e.args.map((a, i) => operand(a, values[i]!)) }, scope);
  };
  const [held, written] = [over((a) => a.held), over((a) => a.written)];
  return readingOf(e.type, held, written);
}

function readingOfWritten(e: Expr): Reading | undefined {
  const value = isFloat(e.type) ? writtenNumber(e) : undefined;
  return value === undefined
    ? undefined
    : { held: roundedAs(e.type, value), written: value, settled: literal(e, value) };
}

function read(e: Expr, scope: LoweringScope): Reading | undefined {
  if (e.op === 'lit') return literalReading(e);
  const written = readingOfWritten(e);
  if (written !== undefined) return written;
  if (e.op === 'unop') {
    const a = read(e.a, scope);
    if (a === undefined) return undefined;
    const held = foldConstNumber({ ...e, a: operand(e.a, a.held) }, scope);
    const settled = a.settled && foldNumericLit({ ...e, a: a.settled });
    const reading = readingOf(e.type, held, -a.written);
    return reading && { ...reading, settled: settled?.op === 'lit' ? settled : undefined };
  }
  if (e.op === 'binop') return binopReading(e, scope);
  if (e.op === 'call') return e.declRef === undefined ? callReading(e, scope) : undefined;
  const constant = abstractLiteralOf(e);
  if (constant !== undefined) return literalReading(constant);
  return e.op === 'varref' || e.op === 'constref' ? scope.resolveIr(e.name)?.oneNumber : undefined;
}

export function oneNumber(e: Expr, scope: LoweringScope): OneNumber | undefined {
  const reading = read(e, scope);
  return reading && { held: reading.held, written: reading.written };
}

export const emittedNumber = (type: ShaderType, value: number): OneNumber => ({
  held: roundedAs(type, value),
  written: value,
});
