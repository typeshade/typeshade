import { describe, expect, it } from 'bun:test';
import { bothTake, NO_LIBRARY_WARNING } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type U = f32 | boolean;
type First = (u: U, y: f32) => f32;
let n: f32 = 0.;
function mark(d: f32): f32 { n = (n * 7. + d) % 997.; return d; }
function some(d: f32): U { n = (n * 7. + d) % 997.; if (d > 3.) { return true; } return d; }
function A(u: U, y: f32): f32 { return typeof u === "number" ? u * y : y; }
function B(u: U, y: f32): f32 { return typeof u === "number" ? u - y : y * 2.; }
function AL(y: f32, u: U): f32 { return typeof u === "number" ? u * y : y; }
function BL(y: f32, u: U): f32 { return typeof u === "number" ? u - y : y * 2.; }
function A2(a: U, b: U, y: f32): f32 { return A(a, y) + B(b, y); }
function B2(a: U, b: U, y: f32): f32 { return B(a, y) - A(b, y); }
function sum(z: f32, s: f32, b: f32): f32 { return z + s * 2. + b * 3.; }
function less(z: f32, s: f32, b: f32): f32 { return z - s * 2. - b * 3.; }
function give(g: First, u: U, x: f32): f32 { return g(u, mark(x)); }
`;

const held = (value: string, before = ''): string => `${HEAD}export function f(x: f32): f32 {
  n = 0.; const v: U = x > 1. ? false : x; const w: U = x > 1. ? 2. : true;
  const h = x > 0. ? A : B; const hl = x > 0. ? AL : BL; const h2 = x > 0. ? A2 : B2;
  ${before} const r = ${value}; return n * 10. + r; }
`;

const agrees = (source: string): void => {
  for (const x of [1, -1, 2.5])
    takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
};

describe('a held call that takes a whole union value runs each argument once (Rule 8.17)', () => {
  it.each([
    ['the union first', 'h(v, mark(3.))'],
    ['the union last', 'hl(mark(3.), v)'],
    ['a union that a call returns', 'h(some(4.), mark(3.))'],
    ['a union that a call returns, last', 'hl(mark(3.), some(2.))'],
    ['a held call as the argument', 'h(v, h(v, mark(3.)))'],
    ['a chosen union', 'h(x > 0. ? v : w, mark(3.))'],
    ['two unions', 'h2(v, some(4.), mark(3.))'],
    ['an arm of a ?:', 'x > 0. ? h(v, mark(3.)) : 7.'],
    ['the other arm of a ?:', 'x > 1. ? 7. : h(v, mark(3.)) + mark(1.)'],
    ['the right of &&', '(x > 0. && h(v, mark(3.)) > 2. ? 1. : 0.)'],
    ['a function received as a parameter', 'give(h, v, 3.)'],
    ['a function chosen in place', '(x > 0. ? A : B)(v, mark(3.))'],
    ['a builtin around the call', 'max(typeof v === "number" ? v : 0., h(w, mark(1.)))'],
  ])('%s', (_name, value) => {
    agrees(held(value));
  });

  it('in the test of a loop', () => {
    agrees(held('i', 'let i = 0.; while (h(v, mark(3.)) + i < 5.) { i += 1.; }'));
  });

  it('reads a mutable argument before a later argument writes it', () => {
    agrees(
      held(
        'h3(z, mark(1.), bump()) + z',
        `let z = 1.; const bump = (): f32 => { z += 1.; return mark(z); };
         const h3 = x > 0. ? sum : less;`,
      ),
    );
  });

  it('copies no constant ahead of the choice', () => {
    const { wgsl } = bothTake(held('h3(4., mark(1.), 5.)', 'const h3 = x > 0. ? sum : less;'), {
      allowedWarnings: [NO_LIBRARY_WARNING],
    }).result;
    expect(wgsl!).toContain('mark(1.0)');
    expect(wgsl!).not.toMatch(/let _arg\w* = 4\.0/);
  });

  it('adds to the atomic once', () => {
    const { wgsl } = bothTake(`"use typeshade";
declare const c: storage<array<atomic<u32>>, "read_write">;
declare const o: storage<array<f32>, "read_write">;
type U = f32 | boolean;
function A(u: U, y: f32): f32 { return typeof u === "number" ? u * y : y; }
function B(u: U, y: f32): f32 { return typeof u === "number" ? u - y : y * 2.; }
@compute([1]) export function main(id: builtin<"global_invocation_id">): void {
  const v: U = o[1] > 1. ? false : o[1]; const h = o[2] > 0. ? A : B;
  o[0] = h(v, f32(atomicAdd(c[0], 1))); }
`).result;
    expect(wgsl!.split('atomicAdd(')).toHaveLength(2);
  });
});
