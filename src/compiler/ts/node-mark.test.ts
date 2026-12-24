// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { Expr } from '../../core/ir/nodes.js';
import { f32T } from '../../core/ir/types.js';
import { mapChildren } from '../../core/ir/visit.js';
import { compile } from './compile.js';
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

describe('the marks in the module that a compile returns', () => {
  const source = `"use typeshade";
const X = 0.7;
const K: f32 = floor(X / 0.1);
const D: f64 = f64(f32(0.1));
let m: f32 = X * 2.;
export function f(a: f32): f32 {
  return a * floor(Math.cbrt(64.)) + f32(0.1) + X * 0.1 + Math.hypot(3., a) + K + f32(D) + m;
}
`;

  it('are equal for two compiles of one program', () => {
    expect(compile(source).module).toEqual(compile(source).module);
  });

  it('hold numbers and nodes of the module, and nothing of the source tree', () => {
    const kinds = new Set<string>();
    const seen = new Set<object>();
    const walk = (value: unknown): void => {
      if (typeof value !== 'object' || value === null || seen.has(value)) return;
      seen.add(value);
      kinds.add(Object.getPrototypeOf(value)?.constructor?.name ?? 'none');
      for (const key of Reflect.ownKeys(value)) walk(Reflect.get(value, key));
    };
    walk(compile(source).module);
    expect([...kinds].sort()).toEqual(['Array', 'Map', 'Object']);
  });
});
