// Verifies: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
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
function rep(): void { gp = new P(); }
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

  it.each([
    'let t = 0.; for (let s = gp.set(mark(2.)).k, i = 0; i < 2; i++) { t += s[0]; }',
    'let t = 0.; let i = 0; for (const s = gp.set(mark(2.)).k; i < 2; i++) { t += s[0]; }',
  ])('runs the calls once in the head of a for: %s', (loop) => {
    runsOnce(`${loop} return t + ${STATE};`);
  });

  it('computes an argument of the last call after the calls before it', () => {
    runsOnce(`const s = gp.set(1.).pair(maybe(gp.v) ?? 7.); return s[0] + s[1] + ${STATE};`);
    runsOnce(`const s = gp.set(1.).set(maybe(gp.v) ?? 7.).k; return s[0] + ${STATE};`);
  });

  it.each([
    ['gp.set(5.).k', 'gp = new P();'],
    ['gp.set(5.).k', 'gp.k = [8., 9.];'],
    ['gp.set(1.).set(5.).k', 'if (x > 0.) { gp.k = [8., 9.]; }'],
    ['ps[h].set(5.).k', 'ps[1] = new P();'],
  ])('refuses the name of %s where its object is replaced later: %s', (chain, replace) => {
    bothRefuse(
      program(`const s = ${chain}; ${replace} return s[0];`),
      'TS8099',
      `"s" names "${chain}", and this statement puts another object there while "s" is still ` +
        'used. That is not supported yet (change 0142, stage 2). Read what you need from "s" ' +
        'before this statement.',
    );
  });

  it.each([
    ['gp.set(5.).k', 't += s[0]; gp.k = [8., 9.];'],
    ['gp.set(5.).k', 't += s[0]; if (x > 0.) { gp = new P(); }'],
    ['gp.k', 't += s[0]; gp.k = [8., 9.];'],
  ])('refuses %s in the head of a for whose body replaces its object: %s', (place, body) => {
    bothRefuse(
      program(`let t = 0.; for (let s = ${place}, i = 0; i < 2; i++) { ${body} } return t;`),
      'TS8099',
      `"s" names "${place}", and this statement puts another object there while "s" is still ` +
        'used. That is not supported yet (change 0142, stage 2). Read what you need from "s" ' +
        'before this statement.',
    );
  });

  it.each([
    'const s = gp.set(5.).k; rep(); return s[0] + gp.k[0] * 10.;',
    'const s = gp.set(5.).k; const u = s; rep(); return u[0];',
    'let t = 0.; for (let s = gp.k, i = 0; i < 2; i++) { t += s[0]; rep(); } return t;',
  ])('keeps the object of a name where a called function replaces it: %s', (body) => {
    runsOnce(body);
  });

  it.each([
    'const s = gp.set(5.).k; s[1] = 3.; rep(); return s[1];',
    'let t = 0.; for (let s = gp.set(5.).k, i = 0; i < 2; i++) { t += s[0]; rep(); } return t;',
  ])('refuses a called function that replaces an object written beside the name: %s', (body) => {
    bothRefuse(
      program(body),
      'TS8099',
      '"s" names "gp.set(5.).k", and this statement puts another object there while "s" is still ' +
        'used. That is not supported yet (change 0142, stage 2). Read what you need from "s" ' +
        'before this statement.',
    );
  });

  it('refuses a call that replaces an object of storage behind a chain', () => {
    const source = `"use typeshade";
class P { k: array<f32, 2>; set(x: f32): P { this.k[0] = x; return this; } }
declare const items: storage<array<P>, "read_write">;
declare const out: storage<array<f32>, "read_write">;
function put(): void { items[0].k = [5., 6.]; }
@compute([1]) export function c() { const s = items[0].set(5.).k; put(); out[0] = s[0]; }
`;
    bothRefuse(
      source,
      'TS8099',
      '"s" names "items[0].set(5.).k", and this statement puts another object there while "s" is ' +
        'still used. That is not supported yet (change 0142, stage 2). Read what you need from "s" ' +
        'before this statement.',
    );
  });

  it('refuses a second name in the head of a for whose body replaces its object', () => {
    bothRefuse(
      program(
        'let t = 0.; for (let s = gp.k, u = s, i = 0; i < 2; i++) ' +
          '{ t += u[0]; gp.k = [8., 9.]; } return t;',
      ),
      'TS8099',
      '"u" names "s", and this statement puts another object there while "u" is still ' +
        'used. That is not supported yet (change 0142, stage 2). Read what you need from "u" ' +
        'before this statement.',
    );
  });

  it.each([
    'const s = gp.set(5.); gp = new P(); return s.v;',
    'let g = new H(); const s = g.me().p.k; g = new H(); return s[0];',
    'let z = x > 0. ? new Z(1.) : new Z(2.); const s = z.set(4.).k; z = new Z(9.); return s[0];',
    'const f = new F(); const s = f.set(5.).k; f.k[0] = 9.; return s[0];',
  ])('takes a later write that puts no other object behind the name: %s', (body) => {
    const held =
      'class H { p: P = new P(); me(): H { return this; } }\n' +
      'class Z { k: array<f32, 2>; constructor(v: f32) { this.k = [v, v]; } ' +
      'set(x: f32): Z { return new Z(this.k[0] + x); } }\n' +
      'class F { k: array<f32, 2> = [3., 4.]; ' +
      'set = (x: f32): F => { this.k[0] = x; return this; }; }\n';
    const source = program(body).replace('export function', () => `${held}export function`);
    takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
  });

  it.each([
    'const s = gp.set(5.).k; const y = s[0]; gp.k = [8., 9.]; return y;',
    'const s = gp.set(5.).k; ps[0] = new P(); return s[0];',
    'let t = 0.; for (let s = gp.k, m = s[0], i = 0; i < 2; i++) { t += m; gp.k = [8., 9.]; } return t;',
    'let t = 0.; for (let s = gp.set(5.).k, m = s[0], i = 0; i < 2; i++) { t += m; gp = new P(); } return t;',
  ])('takes a replaced object that the name does not read after: %s', (body) => {
    runsOnce(body);
  });
});
