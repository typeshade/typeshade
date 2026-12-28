import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const agrees = (program: string, want: number): string => {
  const source = `"use typeshade";\n${program}`;
  expect(typescriptValue(source, 't', [3])).toBe(want);
  return takesAsTypeScript(source, 't', [3], want).result.wgsl!;
};

const HEAD = `let n: f32 = 0.;
function g(k: f32): f32 { n = n * 10. + k; return k; }
function ar(k: f32): array<f32, 3> { n = n * 10. + k; return [k, k, k]; }
class A { n: f32 = 0.; bump(): f32 { this.n += 1.; return this.n; } get next(): f32 { return this.bump(); } }
class U { v: f32; xs: array<f32, 3> = [1., 2., 3.]; constructor(k: f32) { this.v = k; } }
function go(f: () => void): void { f(); }
`;

describe('the body of a void arrow function', () => {
  const runs = (body: string, want: number): string =>
    agrees(
      `${HEAD}export function t(x: f32): f32 { const a = new A(); go(() => ${body}); return a.n + n * 10.; }`,
      want,
    );

  it.each([
    ['a product', 'a.bump() * 2.', 1],
    ['a sign', '-a.bump()', 1],
    ['a comparison of two calls', 'a.bump() === g(1.)', 11],
    ['a getter', 'a.next', 1],
    ['a new object', 'new U(g(4.))', 40],
    ['a choice', 'x > 1. ? a.bump() * 2. : g(7.)', 1],
    ['a right side that is not reached', 'x > 5. && a.bump() > 1.', 0],
  ] as const)('runs the calls of %s', (_, body, want) => {
    runs(body, want);
  });

  it('gives no statement for a body with no call', () => {
    expect(runs('x * 2.', 0)).not.toContain('_unused');
  });
});

describe('the length of an array that a call gives', () => {
  it.each([
    ['of a new object', 'const r = f32(new U(g(1.)).xs.length); return n * 10. + r;', 13],
    ['on the right of a call', 'const r = g(5.) + f32(ar(1.).length); return n * 10. + r;', 518],
    ['on the left of a call', 'const r = f32(ar(1.).length) + g(5.); return n * 10. + r;', 158],
    ['in an arm', 'const r = x > 5. ? ar(1.).length : 2; return n * 10. + f32(r);', 2],
    [
      'in the condition of a loop with a continue',
      'let r = 0.; for (let i = 0; i < ar(1.).length; i++) { if (i === 1) { continue; } r += 1.; } return n * 10. + r;',
      11112,
    ],
    ['as an unsigned number', 'const u: u32 = ar(1.).length; return n * 10. + f32(u - 1);', 12],
  ] as const)('runs the call %s', (_, body, want) => {
    agrees(`${HEAD}export function t(x: f32): f32 { n = 0.; ${body} }`, want);
  });

  it('runs the call in a default parameter and in a field', () => {
    agrees(
      `${HEAD}class Z { k: i32 = ar(1.).length; }
function md(q: i32 = ar(2.).length): i32 { return q; }
export function t(x: f32): f32 { n = 0.; const z = new Z(); return f32(z.k + md() + md(1)) + n * 10.; }`,
      127,
    );
  });

  it('passes the index that runs, and not an array of atomics', () => {
    const { wgsl, module } = bothTake(`"use typeshade";
declare const cs: storage<array<array<atomic<u32>, 4>, 2>, "read_write">;
declare const out: storage<f32[], "read_write">;
let n: f32 = 0.;
function at(): i32 { n += 1.; return 1; }
@compute([1]) export function main(id: builtin<"global_invocation_id">): void {
  const l = f32(cs[at()].length);
  out[id.x] = l + n;
}
`).result;
    expect(wgsl).not.toContain('length_after');
    expect(emitModuleAt(module!, 'O0')).toMatch(/fn length_after\(a0: i32\) -> i32/);
  });

  it('stays a number for an array that no call gives', () => {
    const { wgsl } = bothTake(`"use typeshade";
class B { xs: array<f32, 3> = [1., 2., 3.]; }
export function t(): i32 { const b = new B(); return b.xs.length; }
`).result;
    expect(wgsl).toContain('return 3;');
    expect(wgsl).not.toContain('length_after');
  });
});
