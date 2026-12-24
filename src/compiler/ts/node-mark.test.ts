// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { Expr } from '../../core/ir/nodes.js';
import { f32T } from '../../core/ir/types.js';
import { mapChildren } from '../../core/ir/visit.js';
import { cloneIr } from './context/clone-ir.js';
import { nodeMark } from './node-mark.js';

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const call = (...args: Expr[]): Expr => ({ op: 'call', type: f32T, fn: 'floor', args });

describe('a mark on a node', () => {
  const marks = nodeMark<{ readonly args: readonly Expr[] }>('test');
  const args = [lit(64)];
  const marked = (): Expr => marks.put(call(lit(1)), { args });

  it.each<[string, (e: Expr) => Expr]>([
    ['a spread copy', (e) => ({ ...e })],
    ['mapChildren', (e) => mapChildren(e, (child) => ({ ...child }))],
    ['cloneIr', (e) => cloneIr(e)],
  ])('goes with %s, and names the same arguments', (_, copyOf) => {
    const node = marked();
    const copy = copyOf(node);
    expect(copy).not.toBe(node);
    expect(marks.of(copy)?.args).toBe(args);
  });

  it('is on the node it was put on, and on no other', () => {
    const inner = lit(2);
    const node = marks.put(call(inner), { args });
    expect(marks.of(inner)).toBeUndefined();
    expect(marks.of(lit(2))).toBeUndefined();
    expect(nodeMark<true>('test').of(node)).toBeUndefined();
  });

  it('is in no key and in no text of the node', () => {
    expect(Object.keys(marked())).toEqual(Object.keys(call(lit(1))));
    expect(JSON.stringify(marked())).toBe(JSON.stringify(call(lit(1))));
  });
});
