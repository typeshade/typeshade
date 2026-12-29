// Verifies: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const program = (body: string): string => `"use typeshade";
class R { w: f32 = 1.; }
class P {
  v: f32 = 1.;
  k: array<f32, 2> = [1., 2.];
  r: R = new R();
  get kk(): array<f32, 2> { return this.k; }
  me(x: f32): P { return this; }
  set(x: f32): P { this.k[0] = x; this.v = this.v * 2. + x; return this; }
  pair(x: f32): array<f32, 2> { return [this.v, x]; }
}
let gp: P;
let ps: array<P, 2>;
let n: f32 = 0.;
function mark(x: f32): f32 { n = n * 3. + x; return x; }
function next(): i32 { n += 1.; return i32(n) % 2; }
function maybe(x: f32): f32 | undefined { return x > 2. ? undefined : x; }
export function f(x: f32): f32 {
  gp = new P(); ps = [new P(), new P()]; n = 0.;
  const h = x > 0. ? 1 : 0;
  ${body}
}
@fragment export function fs(q: location<0, vec2>): vec4 { return vec4(f(q.x)); }
`;
const STATE = 'gp.v + gp.k[0] * 3. + ps[0].k[0] * 5. + ps[1].k[0] * 7. + n * 11.';

const runsOnce = (body: string): void => {
  const source = program(body);
  for (const x of [-1, 1, 3])
    takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
};

describe('a declaration from a call chain on one object (Rule 8.8)', () => {
  describe.each([
    'gp.set(5.)',
    'gp.me(mark(2.))',
    'gp.set(mark(1.)).set(mark(2.))',
    'new P().set(mark(5.))',
    'ps[h].set(5.)',
    'ps[next()].set(mark(5.))',
    'gp.set(maybe(x) ?? mark(2.))',
  ])('%s', (chain) => {
    it.each([
      ['a list', '.k', 's[0]'],
      ['an object', '.r', 's.w'],
      ['a getter of a list', '.kk', 's[0]'],
      ['a scalar', '.v', 's'],
    ])('runs each call once before the name of %s', (_kind, field, read) => {
      runsOnce(`const s = ${chain}${field}; return ${read} + ${STATE};`);
    });

    it('runs each call where nothing reads the name', () => {
      runsOnce(`const s = ${chain}.k; return ${STATE};`);
    });
  });

  it.each(['gp.set(5.)', 'gp.me(mark(2.))', 'new P().set(mark(5.))', 'ps[h].set(5.)'])(
    'writes the object of %s through the name',
    (chain) => {
      runsOnce(`let s = ${chain}.k; s[0] = 9.; return s[0] + ${STATE};`);
    },
  );

  it('keeps the order between two declarations', () => {
    const declarations = 'const a = mark(1.), s = gp.set(mark(2.)).k, b = mark(3.);';
    runsOnce(`${declarations} return s[0] + a + b * 2. + ${STATE};`);
  });

  it('runs the calls once in the head of a for', () => {
    const loop = 'for (let s = gp.set(mark(2.)).k, i = 0; i < 2; i++) { t += s[0]; }';
    runsOnce(`let t = 0.; ${loop} return t + ${STATE};`);
  });

  it('computes an argument of the last call after the calls before it', () => {
    runsOnce(`const s = gp.set(1.).pair(maybe(gp.v) ?? 7.); return s[0] + s[1] + ${STATE};`);
  });
});
