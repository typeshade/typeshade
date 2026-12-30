import { isBuiltinCall } from '../builtin-ids.js';
import { isAtomicIntrinsic, isBarrierIntrinsic, SUBGROUP_INTRINSICS } from '../intrinsics.js';
import type { Expr, Stmt } from '../ir/index.js';
import { typeKey } from '../ir/index.js';
import {
  eachReasonOnce,
  exactly,
  larger,
  plus,
  times,
  type Count,
  type Place,
  type Unknown,
} from './count.js';

export interface OperationCount extends Count {
  readonly countedOnce: readonly Unknown[];
}

export interface Operations {
  readonly mathCalls: OperationCount;
  readonly arithmetic: OperationCount;
}

export type OperationKind = keyof Operations;

export const BITWISE_NOT = '~';

const CONVERSIONS = /^(?:[fiu](?:16|32|64)|f64(?:Parts|FromParts|Guard)|bitcast\w*)$/;
const READS = /^(?:texture\w*|storageFetch\w*|arrayLength|workgroupUniformLoad)$/;

export const isMathCall = (fn: string): boolean =>
  fn !== BITWISE_NOT &&
  fn !== 'select' &&
  !CONVERSIONS.test(fn) &&
  !READS.test(fn) &&
  !isAtomicIntrinsic(fn) &&
  !isBarrierIntrinsic(fn) &&
  !SUBGROUP_INTRINSICS.has(fn);

export const isChoiceCall = ({ fn, args }: Extract<Expr, { op: 'call' }>): boolean => {
  const by = args[2]?.type;
  if (fn !== 'mix' || by === undefined) return false;
  return typeKey(by) === 'bool' || (by.kind === 'vec' && by.elem === 'bool');
};

export function operationOf(node: Expr | Stmt): OperationKind | undefined {
  if ('s' in node) return node.s === 'assignOp' ? 'arithmetic' : undefined;
  switch (node.op) {
    case 'binop':
    case 'compare':
    case 'logical':
      return 'arithmetic';
    case 'unop':
      return node.a.op === 'lit' ? undefined : 'arithmetic';
    case 'call':
      if (node.host === true || !isBuiltinCall(node)) return undefined;
      if (node.fn === BITWISE_NOT) return 'arithmetic';
      return isMathCall(node.fn) && !isChoiceCall(node) ? 'mathCalls' : undefined;
    default:
      return undefined;
  }
}

const NONE: OperationCount = { ...exactly(0), countedOnce: [] };
const ONE: OperationCount = { ...exactly(1), countedOnce: [] };

export const NO_OPERATIONS: Operations = { mathCalls: NONE, arithmetic: NONE };

export const oneOperation = (kind: OperationKind): Operations => ({
  ...NO_OPERATIONS,
  [kind]: ONE,
});

export const notCounted = (reason: Unknown): Operations => {
  const count = { value: null, unknown: [reason], countedOnce: [] };
  return { mathCalls: count, arithmetic: count };
};

const together = (a: readonly Unknown[], b: readonly Unknown[]): readonly Unknown[] =>
  b.length === 0 ? a : a.length === 0 ? b : eachReasonOnce([...a, ...b]);

const sum = (a: OperationCount, b: OperationCount, at: Place): OperationCount => ({
  ...plus(a, b, at),
  countedOnce: together(a.countedOnce, b.countedOnce),
});

const largest = (a: OperationCount, b: OperationCount, at: Place): OperationCount => ({
  ...larger(a, b, at),
  countedOnce: together(a.countedOnce, b.countedOnce),
});

const repeated = (a: OperationCount, n: number, at: Place): OperationCount =>
  n === 0 ? NONE : { ...times(a, exactly(n), at), countedOnce: a.countedOnce };

const marked = (a: OperationCount, once: Unknown): OperationCount =>
  a.value === 0 ? a : { ...a, countedOnce: together(a.countedOnce, [once]) };

const eachKind = (to: (kind: OperationKind) => OperationCount): Operations => ({
  mathCalls: to('mathCalls'),
  arithmetic: to('arithmetic'),
});

export const bothOf = (a: Operations, b: Operations, at: Place): Operations =>
  eachKind((k) => sum(a[k], b[k], at));

export const eitherOf = (a: Operations, b: Operations, at: Place): Operations =>
  eachKind((k) => largest(a[k], b[k], at));

export const inTurns = (a: Operations, turns: number, at: Place): Operations =>
  eachKind((k) => repeated(a[k], turns, at));

export const countedAsOneTurn = (a: Operations, loop: Unknown): Operations =>
  eachKind((k) => marked(a[k], loop));

export const sizeOf = ({ mathCalls, arithmetic }: Operations): number =>
  (mathCalls.value ?? Infinity) + (arithmetic.value ?? Infinity);
