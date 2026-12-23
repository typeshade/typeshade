// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { f32T } from '../../../core/ir/types.js';
import { bothTake } from '../../../testing/both-halves.js';
import { cloneIr } from '../context.js';
import { asCopy, isCopy } from '../copied-value.js';
import { isReadAtCall, readAtCall, runningFirst, runsFirst, stripMoved } from './moved.js';

const n: Expr = { op: 'varref', type: f32T, name: 'n' };

const marked = (): Expr => runningFirst(readAtCall(asCopy(n)), [n]);

const marksIn = (value: unknown, seen = new Set<unknown>()): string[] => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  return Reflect.ownKeys(value).flatMap((key) => [
    ...(typeof key === 'string' && key.startsWith('__') ? [key] : []),
    ...marksIn((value as Record<PropertyKey, unknown>)[key], seen),
  ]);
};

const PROGRAM = `"use typeshade";
interface P { k: f32 }
let ga: array<f32, 2> = [1., 2.];
let n: f32 = 0.;
function maybe(): i32 | undefined { n += 1.; return 0; }
function bump(p: P): f32 { p.k += 1.; return 0.; }
function r(p: P, i: f32): f32 { return p.k + i; }
@fragment export function fs(): vec4 {
  let c = 0.; const inc = (): f32 => { c += 1.; return c; }; const held = inc; held();
  let e = 0.; const up = (): f32 => { e += 1.; return e; }; const rd = (a: f32): f32 => e + a;
  const p: P = { k: 3. };
  let gz: array<f32, 2> = [0., 0.]; [gz[maybe() ?? 1], gz[1]] = ga.slice();
  gz[maybe() ?? 1] += rd(up()) + r(p, bump(p)); return vec4(gz[0], gz[1], c, n);
}
`;

describe('the marks that the front end leaves for the order of an expression', () => {
  it('stay on a node that is made again', () => {
    for (const again of [{ ...marked() }, cloneIr(marked())]) {
      expect(isCopy(again)).toBe(true);
      expect(isReadAtCall(again)).toBe(true);
      expect(runsFirst(again)).toEqual(['n']);
    }
  });

  it('are all taken off by stripMoved', () => {
    const f: FuncDecl = {
      name: 'f',
      params: [],
      ret: f32T,
      body: [{ s: 'return', expr: marked() }],
    };
    expect(marksIn(f)).not.toEqual([]);
    stripMoved([f]);
    expect(marksIn(f)).toEqual([]);
  });

  it('reach no target', () => {
    expect(marksIn(bothTake(PROGRAM).result.module.funcs)).toEqual([]);
  });
});
