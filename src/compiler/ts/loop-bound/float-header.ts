// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { localsWrittenIn } from '../../../core/passes/opt/expr-utils.js';
import type { LoweringScope } from '../context.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { readCond } from './exit-compare.js';
import { oneNumber, type OneNumber } from './float-exact.js';
import { F32, F64, floatWalk, type FloatFormat } from './float-walk.js';
import { stepBy, stepOperand, stepText } from './step.js';

const FORMATS: ReadonlyMap<string, FloatFormat> = new Map([
  ['f32', F32],
  ['f64', F64],
]);

export function refusedFloatHeader(
  pre: readonly Stmt[],
  cond: Expr,
  updates: readonly Stmt[],
  scope: LoweringScope,
  writtenInBody: (counter: string) => boolean,
): { message: string; code: TsCode } | undefined {
  for (const init of pre) {
    if (init.s !== 'var' || init.init === undefined) continue;
    const format = FORMATS.get(typeKey(init.type));
    if (format === undefined) continue;
    const others = pre.filter((s) => s !== init);
    const steps = updates.filter((u) => writes([u], init.name));
    if (steps.length !== 1 || writes(others, init.name)) continue;
    const shown = scope.resolveIr(init.name)?.name ?? init.name;
    const sentence = headerSentence(init.name, shown, init.init, cond, steps[0]!, scope, format);
    if (sentence !== undefined && !writtenInBody(shown)) {
      return { message: sentence, code: TS_CODES.LOOP_INFINITE };
    }
  }
  return undefined;
}

const writes = (stmts: readonly Stmt[], name: string): boolean => localsWrittenIn(stmts).has(name);

const asShown = ({ held, written }: OneNumber): number =>
  Math.fround(written) === held ? written : held;

function integerAdvice(numbers: readonly OneNumber[]): string {
  const holds = (lo: number, hi: number): boolean =>
    numbers.every(({ written }) => written >= lo && written <= hi);
  const types = [
    ...(holds(-2147483648, 2147483647) ? ['i32(...)'] : []),
    ...(holds(0, 4294967295) ? ['u32(...)'] : []),
  ];
  return types.length === 0
    ? ''
    : ` Count in an integer: start the counter with ${types.join(' or ')}.`;
}

function headerSentence(
  name: string,
  shown: string,
  first: Expr,
  cond: Expr,
  update: Stmt,
  scope: LoweringScope,
  format: FloatFormat,
): string | undefined {
  const exit = readCond(cond, name, scope);
  const operand = stepOperand(update, name);
  if (exit === undefined || operand === undefined) return undefined;
  const start = oneNumber(first, scope);
  const bound = oneNumber(exit.bound, scope);
  const by = oneNumber(operand.by, scope);
  if (start === undefined || bound === undefined || by === undefined) return undefined;
  if (![start, by].every((n) => Number.isFinite(Math.fround(n.held)))) return undefined;
  const walk = floatWalk(start.held, exit.cop, bound.held, stepBy(operand.bop, by.held), format);
  if (walk === undefined) return undefined;
  const text = stepText(shown, stepBy(operand.bop, asShown(by)));
  const header = `for (${shown} = ${asShown(start)}; ${shown} ${exit.cop} ${asShown(bound)}; ${text})`;
  if (typeof walk !== 'number') {
    const why =
      walk.back === undefined
        ? `leaves "${shown}" at ${walk.at} in ${format.name}.`
        : `moves "${shown}" between ${walk.at} and ${walk.back}.`;
    return `${header} does not exit: "${text}" ${why}`;
  }
  const numbers = { start, bound, step: by };
  const isWhole = Object.values(numbers).every((n) => Number.isInteger(n.written));
  if (!isWhole || operand.bop === '/') return undefined;
  const steps = stepBy(operand.bop, by.written);
  const written = floatWalk(start.written, exit.cop, bound.written, steps, F64);
  if (written === undefined || written === walk) return undefined;
  const asWritten = typeof written === 'number' ? times(written) : 'without an end';
  const lost = Object.entries(numbers).find(([, n]) => n.held !== n.written);
  const why =
    lost === undefined
      ? `${format.name} does not hold every value of "${shown}"`
      : `the ${lost[0]} is ${lost[1].held} in f32, not ${lost[1].written}`;
  const loop = `for (${shown} = ${start.written}; ${shown} ${exit.cop} ${bound.written}; ${stepText(shown, steps)})`;
  return `${loop} runs ${times(walk)} in ${format.name} and ${asWritten} as written: ${why}.${integerAdvice([start, bound, by])}`;
}

const times = (n: number): string => (n === 1 ? '1 time' : `${n} times`);
