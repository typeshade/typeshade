import { describe, expect, it } from 'vitest';
import type { Expr } from '../../../core/ir/nodes.js';
import { f32T } from '../../../core/ir/types.js';
import { fillArray } from '../array-ops.js';
import type { LoweringScope } from '../context.js';
import { zeroExprOf } from '../lower/class-methods/zero-expr.js';
import { zeroOfArrayElement } from '../lower/expression-array/element.js';
import { zeroOfInner } from '../optional/values.js';
import { MAX_ELEMENTS_OUTSIDE_STORAGE, type ArrayShape } from './limits.js';
import { elementsOrStandIn } from './stand-in.js';

const zero: Expr = { op: 'lit', type: f32T, value: 0 };
const arrayOf = (size: number): ArrayShape => ({ kind: 'array', elem: f32T, size });
const noScope = {} as LoweringScope;
const noStructs = () => undefined;

const nodes = (e: Expr | undefined): number =>
  e === undefined ? 0 : e.op === 'construct' ? 1 + e.args.reduce((n, a) => n + nodes(a), 0) : 1;

const sites: [string, (size: number) => Expr | undefined][] = [
  ['elementsOrStandIn', (n) => elementsOrStandIn(arrayOf(n), zero)],
  ['zeroExprOf', (n) => zeroExprOf(arrayOf(n), noScope)],
  ['zeroOfArrayElement', (n) => zeroOfArrayElement(arrayOf(n), noScope)],
  ['zeroOfInner', (n) => zeroOfInner(arrayOf(n), noStructs)],
  ['fillArray', (n) => fillArray(f32T, n, zero)],
];

const ABOVE = [MAX_ELEMENTS_OUTSIDE_STORAGE + 1, 100_000_000, 2 ** 32, 1e40, Infinity, NaN];

describe.each(sites)('%s above the limit', (_, site) => {
  it.each(ABOVE)('is one node for a length of %s', (size) => {
    expect(nodes(site(size))).toBe(1);
  });

  it('lists every element at the limit and below', () => {
    expect(nodes(site(MAX_ELEMENTS_OUTSIDE_STORAGE))).toBe(MAX_ELEMENTS_OUTSIDE_STORAGE + 1);
    expect(nodes(site(4))).toBe(5);
  });
});

describe('a nested array above the limit', () => {
  it('holds one node for the outer array and one for the inner', () => {
    const inner = arrayOf(100_000_000);
    const outer: ArrayShape = { kind: 'array', elem: inner, size: 2 };
    expect(nodes(zeroExprOf(outer, noScope))).toBe(1 + 2 * 1);
  });
});
