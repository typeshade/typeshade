import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { fnReads } from './effects.js';
import { seedDiscardable, whatSettlingSees } from './inline-small-cost.js';

const base = bothTake(`"use typeshade";
let state: f32 = 1;
function g(x: f32): f32 { return x * 2; }
function f(x: f32): f32 { return g(x) + g(x + 1); }
@fragment
export function fs(uv: location<0, vec2>): location<0, vec4> {
  state = uv.x;
  return vec4(f(uv.x), state, 0, 1);
}`).result.module;

const named = (name: string): FuncDecl => base.funcs.find((f) => f.name === name)!;
const f32 = named('g').ret;
const x: Expr = { op: 'param', type: f32, name: 'x' };
const state: Expr = { op: 'varref', type: f32, name: 'state' };
const calling = (fn: string): Stmt => ({
  s: 'let',
  name: 'called',
  expr: { op: 'call', type: f32, fn, args: [x] },
});

function withG(change: (g: FuncDecl) => FuncDecl, rest: Partial<ModuleDecl> = {}): ModuleDecl {
  return { ...base, ...rest, funcs: base.funcs.map((f) => (f.name === 'g' ? change(f) : f)) };
}
const starting = (s: Stmt) => withG((g) => ({ ...g, body: [s, ...g.body] }));

function seen(m: ModuleDecl, seededBy = 'f'): string {
  const first = m.funcs.find((f) => f.name === seededBy)!;
  return whatSettlingSees(['g'], m, seedDiscardable(first, m));
}

const readingState = (): ModuleDecl => starting({ s: 'let', name: 'read', expr: state } as const);

function readsAsked(m: ModuleDecl): ModuleDecl {
  fnReads(m);
  return m;
}

const DIFFERENT: readonly (readonly [string, () => string, () => string])[] = [
  [
    'is not in the module',
    () => seen(base),
    () => seen({ ...base, funcs: base.funcs.filter((f) => f.name !== 'g') }),
  ],
  [
    'writes a variable of the module',
    () => seen(base),
    () => seen(starting({ s: 'assign', target: state, expr: x })),
  ],
  [
    'writes its parameter through inout',
    () => seen(base),
    () =>
      seen(
        withG((g) => ({
          ...g,
          params: g.params.map((p) => ({ ...p, mode: 'inout' as const })),
          body: [{ s: 'assign', target: x, expr: state }, ...g.body],
        })),
      ),
  ],
  ['loads an atomic', () => seen(base), () => seen(starting(calling('atomicLoad')))],
  [
    'calls a pure host function',
    () => seen(base),
    () =>
      seen(
        withG((g) => ({ ...g, body: [calling('host'), ...g.body] }), {
          externs: [
            {
              kind: 'function',
              name: 'host',
              params: [{ name: 'v', type: f32 }],
              ret: f32,
              pure: true,
            },
          ],
        }),
      ),
  ],
  [
    'reads a variable, where the reads are known',
    () => seen(readsAsked(withG((g) => g))),
    () => seen(readsAsked(readingState())),
  ],
  [
    'can be dropped',
    () => seen(withG((g) => g)),
    () =>
      seen(
        withG((g) => g),
        'g',
      ),
  ],
];

describe('whatSettlingSees', () => {
  for (const [what, before, after] of DIFFERENT)
    it(`differs for a callee that ${what}`, () => {
      expect(after()).not.toBe(before());
    });

  it('is the same for the same callees in a new module', () => {
    expect(seen(withG((g) => ({ ...g })))).toBe(seen(base));
  });
});
