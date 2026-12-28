// Verifies: Rule 7.9, Rule 8.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { startDebugSession } from '../../../debug/session.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const ENTRY = `
@fragment export function fs(q: location<0, vec2>): vec4 { return vec4(f(q.x)); }
`;

const agrees = (body: string, before = ''): string => {
  const source = `"use typeshade"\n${before}export function f(x: f32): f32 { ${body} }${ENTRY}`;
  const [up, down] = [1, -1].map(
    (x) => takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x])).result.wgsl!,
  );
  expect(up).toBe(down!);
  return up!;
};

const count = (text: string, part: string): number => text.split(part).length - 1;

const S = `class S { v: f32 = 0.; }
let n: f32 = 0.;
function mark(d: f32): f32 { n = n * 10. + d; return d; }
function R1(s: S, y: f32): f32 { return s.v * 10. + y; }
function R2(s: S, y: f32): f32 { return s.v * 100. - y; }
function A1(a: array<f32, 2>, y: f32): f32 { return a[0] * 10. + y; }
function A2(a: array<f32, 2>, y: f32): f32 { return a[1] * 100. - y; }
function I1(m: f32, y: f32): f32 { return m * 10. + y; }
function I2(m: f32, y: f32): f32 { return m - y * 7.; }
`;

describe('an object before an argument that runs, given to a held function (Rule 7.9)', () => {
  const start = 'n = 0.; const a = new S(); a.v = 1.; const g = x > 0. ? R1 : R2;';
  const end = 'return r + a.v * 1024. + n / 512.;';

  it.each([
    ['writes the object itself', 'const w = (): f32 => { a.v = 5.; return 2.; };', 'g(a, w())'],
    ['writes it through its own parameter', '', 'g(a, bump(a))'],
    ['writes another object', 'const b = new S(); b.v = 3.;', 'g(a, bump(b))'],
    ['writes no object', '', 'g(a, mark(4.))'],
  ])('gives the value of TypeScript where the later argument %s', (_name, before, call) => {
    const bump = 'function bump(s: S): f32 { s.v += 4.; return mark(2.); }\n';
    agrees(`${start} ${before} const r = ${call}; ${end}`, S + bump);
  });

  it('gives the value of TypeScript where a chosen function writes the object', () => {
    const writers = `function W1(s: S, y: f32): f32 { s.v += y; return s.v; }
function W2(s: S, y: f32): f32 { s.v *= y; return s.v + 1.; }
`;
    agrees(
      `n = 0.; const a = new S(); a.v = 3.; const g = x > 0. ? W1 : W2;
       const r = g(a, mark(2.)); ${end}`,
      S + writers,
    );
  });

  it('gives the value of TypeScript for an array, and for an element of an index that changes', () => {
    agrees(
      `const a: array<f32, 2> = [1., 2.]; const g = x > 0. ? A1 : A2;
       const w = (): f32 => { a[0] = 30.; a[1] = 40.; return 2.; };
       const r = g(a, w()); return r + a[0];`,
      S,
    );
    agrees(
      `const xs: array<S, 2> = [new S(), new S()]; xs[0].v = 1.; xs[1].v = 2.; let i = 0;
       const g = x > 0. ? R1 : R2; const step1 = (): f32 => { i += 1; return 3.; };
       return g(xs[i], step1()) + f32(i) * 1000.;`,
      S,
    );
  });

  it('takes a number that a later argument changes as it was', () => {
    agrees(
      `let m = 1.; const g = x > 0. ? I1 : I2; const w = (): f32 => { m += 1.; return m; };
       return g(m, w()) + m * 1000.;`,
      S,
    );
  });

  const TEXTURE = `declare const t: texture_2d<f32>;
declare const s: sampler;
class M { v: f32 = 0.; }
function fbm(p: vec2): f32 { let r = 0.; let a = p;
  for (let i = 0; i < 4; i++) { r += textureSample(t, s, a).x; a = a * 2.; } return r; }
function m1(m: M, y: f32): f32 { return m.v + y; }
function m2(m: M, y: f32): f32 { return m.v * y; }
`;
  const sampled = (call: string): string =>
    bothTake(`"use typeshade";
${TEXTURE}@fragment export function fs(q: location<0, vec2>): vec4 {
  const m = new M(); m.v = q.y; const h = q.x > 0. ? m1 : m2; return vec4(${call}); }`).result
      .wgsl!;

  it('samples in uniform control flow behind an object', () => {
    const wgsl = sampled('h(m, fbm(q))');
    const entry = wgsl.slice(wgsl.indexOf('@fragment'));
    expect(count(entry, 'fbm(q)')).toBe(1);
    expect(entry.indexOf('fbm(q)')).toBeLessThan(entry.indexOf('switch '));
  });

  it('samples once in a nest of such calls', () => {
    const wgsl = sampled('h(m, h(m, h(m, textureSample(t, s, q).x)))');
    expect(count(wgsl.slice(wgsl.indexOf('@fragment')), 'textureSample(')).toBe(1);
    expect(count(wgsl, 'switch ')).toBe(2);
  });

  it('runs a subgroup call once behind an array', () => {
    const wgsl = bothTake(`"use typeshade";
declare const o: storage<array<f32>, "read_write">;
function a1(a: array<f32, 2>, y: f32): f32 { return a[0] + y; }
function a2(a: array<f32, 2>, y: f32): f32 { return a[1] * y; }
@compute([4]) export function main(id: builtin<"local_invocation_id">): void {
  const a: array<f32, 2> = [1., 2.]; const h = id.x > 1 ? a1 : a2; o[id.x] = h(a, subgroupAdd(1.)); }`)
      .result.wgsl!;
    expect(count(wgsl, 'subgroupAdd(')).toBe(1);
  });
});

describe('the arguments of a held call in written order (Rule 7.9)', () => {
  it('runs the argument of a held call once (issue #2928)', () => {
    agrees(
      `B = 5.; const g: array<F, 2> = [wB, sq]; const r = g[x > 0. ? 1 : 0](g[0](x));
       return r + B * 100.;`,
      `type F = (a: f32) => f32;
let B: f32 = 5.;
function wB(a: f32): f32 { B += 1.; return a; }
function sq(a: f32): f32 { return a * 0.5; }
`,
    );
  });

  it('runs an argument that tests a union after the one before it (issue #3052)', () => {
    agrees(
      `s = 0.; const h: (z: f32, y: f32) => f32 = x > 0. ? add : sb;
       const c: f32 | boolean = x > 0. ? 3. : true;
       const r = h(g(1.), (e(5.) ?? 6.) + (typeof c === 'number' ? 2. : 3.)); return s * 100. + r;`,
      `let s: f32 = 0.;
function g(z: f32): f32 { s = s * 7. + z; return z; }
function e(z: f32): f32 | undefined { g(z); return z > 4. ? undefined : z; }
function add(z: f32, y: f32): f32 { return z + y * 3.; }
function sb(z: f32, y: f32): f32 { return z - y; }
`,
    );
  });

  it('leaves an absent optional argument unbound', () => {
    const wgsl = agrees(
      'n = 0.; const g = x > 0. ? p1 : p2; return g(undefined, mark(2.)) + n;',
      `${S}function p1(a?: f32, b?: f32): f32 { return (a ?? 3.) + (b ?? 4.); }
function p2(a?: f32, b?: f32): f32 { return (a ?? 5.) * (b ?? 6.); }
`,
    );
    expect(wgsl).not.toMatch(/ptr<function|_arg\w*: _opt/);
  });

  const ONE = `${S}type F1 = (a: f32) => f32;
function mk(c: f32): F1 { return (a: f32): f32 => a * c; }
`;

  it('leaves the argument in a call of a function value that holds one function', () => {
    const wgsl = agrees('n = 0.; const g = mk(x); return g(mark(2.)) + n;', ONE);
    expect(wgsl).not.toContain('_arg');
  });

  it('adds no function for such a call in the test of a loop', () => {
    const { module } = bothTake(`"use typeshade"
${ONE}export function f(x: f32): f32 {
  n = 0.; const g = mk(x); let i = 0.; while (g(mark(i)) < 3. && i < 3.) { i += 1.; } return i + n; }
${ENTRY}`).result;
    expect(module!.funcs.map((f) => f.name)).not.toContain('call_held');
  });

  it('evaluates once the index of an element that the chosen function writes', () => {
    agrees(
      `n = 0.; const xs: array<S, 2> = [new S(), new S()]; xs[1].v = 5.;
       const at = (): i32 => { n += 1.; return i32(n) % 2; };
       const g = x > 0. ? W1 : W2; const r = g(xs[at()], 2.);
       return r + n * 100. + xs[0].v * 7. + xs[1].v * 1000.;`,
      `${S}function W1(s: S, y: f32): f32 { s.v += y; return s.v; }
function W2(s: S, y: f32): f32 { s.v *= y; return s.v + 1.; }
`,
    );
  });

  it('names the function that writes an object, and the type of the held value', () => {
    const chosen = (body: string): string => `"use typeshade";
interface P { a: f32 }
const KEPT: P = { a: 2. };
let n: f32 = 0.;
function mark(d: f32): f32 { n += d; return d; }
function reads(p: P, z: f32): f32 { return p.a * z; }
function adds(p: P, z: f32): f32 { p.a += z; return p.a; }
function also(p: P, z: f32): f32 { return p.a - z; }
@fragment export function fs(q: location<0, vec2>): vec4 { ${body} }`;
    const refused = (body: string, code: string, words: string): void => {
      const { compiler, editor } = bothHalves(chosen(body));
      expect(compiler).toHaveLength(1);
      expect(editor).toEqual(compiler);
      expect(compiler[0]).toContain(code);
      expect(compiler[0]).toContain(words);
    };
    refused(
      'const g = q.x > 0. ? reads : adds; return vec4(g(KEPT, mark(1.)));',
      'TS8073',
      '"adds" writes its parameter "p"',
    );
    refused(
      `let a: P = { a: 1. }; const sw = (): f32 => { a = { a: 9. }; return 2.; };
        let hw: () => f32 = (): f32 => { a.a += 4.; return a.a; };
        if (q.y > 0.) { hw = (): f32 => { a.a += 6.; return 1.; }; }
        const g = q.x > 0. ? reads : also; return vec4(g(a, adds(a, 1.)) + hw() + sw());`,
      'TS8099',
      'a call passes it to "(p1: P, p2: f32) => f32"',
    );
  });

  it('refuses an argument of another type once, at the call', () => {
    const source = `"use typeshade";
function a1(a: f32, b: vec2): f32 { return a + b.x; }
function a2(a: f32, b: vec2): f32 { return a - b.y; }
@fragment export function fs(q: location<0, vec2>): vec4 {
  const g = q.x > 0. ? a1 : a2;
  return vec4(g(dpdx(q.x), vec3(1.)));
}`;
    const { result } = bothRefuse(source, 'TS8003', 'Argument 2 of "a1" type mismatch.');
    expect(source.slice(result.diagnostics[0]!.start)).toStartWith('g(dpdx(q.x), vec3(1.))');
  });
});

describe('a debugger pause in the arguments of a held call (Rule 3.2)', () => {
  it('stops on the line that each argument is written on', () => {
    const { module } = bothTake(`"use typeshade";
let n: f32 = 0.;
function w(x: f32): f32 { n += x; return n; }
function a1(a: f32, b: f32): f32 { return a + b; }
function a2(a: f32, b: f32): f32 { return a * b; }
@fragment
export function fs(q: location<0, vec2>): vec4 {
  const f = q.x > 0. ? a1 : a2;
  const r = f(
    w(1.),
    w(2.) * 3.,
  );
  return vec4(r);
}`).result;
    const session = startDebugSession(module!, 'fs', [[1, 2]]);
    const lines: number[] = [];
    for (; session.pause !== undefined; session.stepOver())
      if (lines.at(-1) !== session.pause.span.line) lines.push(session.pause.span.line);
    expect(lines).toEqual([7, 9, 10, 8, 12]);
  });
});

describe('an argument that a later one cannot change (Rule 8.5)', () => {
  it('names no texture and no constant ahead of the choice', () => {
    const { wgsl } = bothTake(`"use typeshade";
declare const t: texture_2d<f32>;
type Read = (t: texture_2d<f32>, x: f32, y: f32) => f32;
let n: f32 = 0.;
function mark(x: f32): f32 { n = n * 10. + x; return x; }
function near(t: texture_2d<f32>, x: f32, y: f32): f32 { return textureLoad(t, vec2i(0), 0).x * x * y; }
function far(t: texture_2d<f32>, x: f32, y: f32): f32 { return textureLoad(t, vec2i(1), 0).x + x - y; }
@fragment
export function fs(q: location<0, vec2>): vec4 {
  const read: Read = q.x > 0. ? near : far;
  return vec4(read(t, 4., mark(1.)) + n);
}`).result;
    expect(wgsl!.match(/let _arg\w* = .*;/g)).toEqual(['let _arg = mark(1.0);']);
  });
});
