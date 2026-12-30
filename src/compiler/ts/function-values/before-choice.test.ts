// Verifies: Rule 7.9, Rule 8.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { startDebugSession } from '../../../debug/session.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { agreesWithJavaScript, textureKernel } from '../../../testing/texture-programs.js';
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

describe('an argument that a chosen function does not take (Rule 7.9)', () => {
  const declarations = `let ga: array<f32, 2> = [1., 2.];
let n: f32 = 0.;
function mark(d: f32): f32 { n = n * 10. + d; return d; }
function wrg(a: f32): f32 { ga[1] = a; return a; }
function rep(a: f32): f32 { ga = [a, 41.]; return 1.; }
function plus(a: f32): f32 { return a + 1.; }
function twice(a: f32): f32 { return a * 2.; }
function more(a: f32, b?: f32): f32 { return a + (b ?? 3.); }
function pair(a: f32, b: f32): f32 { return a * 3. + b; }
`;
  const start = 'ga = [1., 2.]; n = 0.;';
  const one = 'const e: (a: f32, b?: f32) => f32 = x > 0. ? plus : twice;';
  const two = 'const e: (a: f32, b?: f32) => f32 = x > 0. ? plus : more;';

  it.each([
    ['after a read of the list that it writes', 'ga[1] * 10. + e(1., wrg(4.))'],
    ['after the argument before it', 'ga[1] * 10. + e(wrg(3.), wrg(4.)) + ga[1]'],
    ['after a call and before a read', 'wrg(5.) * 10. + e(ga[1], rep(4.)) + ga[1]'],
    ['after the first argument of the outer call', 'pair(ga[1], e(1., wrg(4.)))'],
    ['between two calls', 'mark(1.) * 100. + e(mark(2.), mark(3.)) * 10. + mark(4.) + n'],
    ['inside another held call', 'n * 5. + e(1., e(1., mark(3.))) + n * 10.'],
  ])('runs %s', (_name, value) => {
    for (const held of [one, two]) agrees(`${start} ${held} return ${value};`, declarations);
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

describe('the length of a nest of held calls (Rule 7.9)', () => {
  const nest = (depth: number, wrap: (inner: string) => string): number => {
    let value = 'x';
    for (let i = 0; i < depth; i++) value = wrap(value);
    return agrees(
      `const g = x > 0. ? plus : twice; return ${value};`,
      `function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 0.5; }
function maybe(x: f32): f32 | undefined { return x > 2. ? undefined : x; }
`,
    ).length;
  };

  it.each([
    ['a call as the argument', (inner: string) => `g(${inner})`],
    ['a call left of ??', (inner: string) => `g(maybe(${inner}) ?? 1.)`],
    ['a call in an arm of a ?:', (inner: string) => `g(x > 1. ? ${inner} : 1.)`],
  ] as const)('grows by the same text with each level: %s', (_name, wrap) => {
    const early = nest(4, wrap) - nest(3, wrap);
    const late = nest(8, wrap) - nest(7, wrap);
    expect(early).toBeGreaterThan(0);
    expect(late).toBeLessThan(early * 1.5);
  });
});

describe('a held call whose functions take other sets of strings (Rule 7.9)', () => {
  const held = `let n = 0.; const g = (d: f32): f32 => { n += d; return n; };
const p = (k: K3, y: f32): f32 => y + (k === 'b' ? 0. : 30.); const q = (k: K2, y: f32): f32 => y + 2.;
const s: (k: K2, y: f32) => f32 = x > 0. ? p : q;`;
  const types = `type K3 = 'a' | 'b' | 'c'; type K2 = 'b' | 'c';\n`;

  it.each([
    ['in a statement', "return s('b', g(3.)) + n * 1000.;"],
    [
      'in the test of a while',
      "let i = 0.; while (s('b', g(1.)) < 4.) { i += 1.; } return i * 10. + n;",
    ],
  ] as const)('takes a string literal %s', (_name, use) => {
    agrees(`${held} ${use}`, types);
  });
});

describe('an argument for an optional parameter of a held function (Rule 7.9, Rule 8.18)', () => {
  const state = `let n: f32 = 0.;
function mark(d: f32): f32 { n = n * 7. + d; return d; }
function maybe(x: f32): f32 | undefined { return x > 2. ? undefined : x; }
`;
  const strings = `${state}function sa(x: f32, s: 'a' | 'b' = 'b'): f32 { return s === 'a' ? x : x * 2.; }
function sb(x: f32, s: 'a' | 'b' = 'a'): f32 { return s === 'a' ? x * 3. : x * 4.; }
`;
  const values = `${state}function A(x: f32, y: f32 = mark(4.)): f32 { return x - y; }
function B(x: f32, y: f32 = 5.): f32 { return x * y; }
function A1(x: f32): f32 { return x + 1.; }
function B1(x: f32): f32 { return x * 3.; }
`;

  it.each([
    ['a string', "return h(x, 'a');"],
    ['a string that a ?: picks', "return h(x, x > 1. ? 'b' : 'a');"],
    ['a string beside an argument that writes', "return h(mark(3.), 'a') + n;"],
    ['a string in a nest', "return h(h(h(x, 'a'), 'b'), 'a');"],
    [
      'a string in the test of a while',
      "let i = 0.; while (h(mark(1.), 'a') + i < 5.) { i += 1.; } return i + n;",
    ],
  ] as const)('takes %s', (_name, use) => {
    agrees(`n = 0.; const h: (x: f32, s?: 'a' | 'b') => f32 = x > 0. ? sa : sb; ${use}`, strings);
  });

  it.each([
    ['a number', 'h(mark(2.), 3.)'],
    ['a sum of a local', 'h(mark(2.), k + 1.)'],
    ['a ?: of numbers', 'h(mark(2.), x > 1. ? k : 3.)'],
    ['undefined', 'h(mark(2.), undefined)'],
    ['nothing', 'h(mark(2.))'],
    ['a value that may be undefined', 'h(mark(2.), maybe(x))'],
    ['an argument that writes', 'h(mark(2.), mark(3.))'],
    ['a call of a builtin function', 'h(mark(2.), max(k, 3.))'],
    ['a call of a held function', 'h(mark(2.), g(x))'],
    ['an optional result of a held argument', 'h(1., maybe(g(x)))'],
    ['an optional result of a held argument that writes', 'h(1., maybe(g(mark(x))))'],
    ['a ?: of an optional result', 'h(1., x > 1. ? maybe(g(x)) : g(2.))'],
    ['a nest of optional results', 'h(1., maybe(h(1., maybe(h(1., maybe(g(x)))))))'],
  ] as const)('takes %s where a default calls', (_name, call) => {
    agrees(
      `n = 0.; const k = 2.; const g = x > 1. ? A1 : B1;
const h: (x: f32, y?: f32) => f32 = x > 0. ? A : B; return ${call} + n;`,
      values,
    );
  });

  it.each([
    'u ?? 5.',
    'u !== undefined ? u : 2.',
    'x > 1. ? u ?? 1. : 2.',
    'u ?? mark(5.)',
    '(u ?? 5.)!',
  ])('takes %s, which is never undefined, where a default calls', (arg) => {
    const held = 'const h: (x: f32, y?: f32) => f32 = x > 0. ? A : B;';
    const u = 'const u: f32 | undefined = x > 0. ? 20. : undefined;';
    agrees(`n = 0.; ${u} ${held} return h(mark(2.), ${arg}) + n;`, values);
  });

  const plain = `${state}type U = f32 | boolean;
function C(x: f32, y: f32 = 4.): f32 { return x + y; }
function D(x: f32, y?: f32): f32 { return y === undefined ? x : x * y; }
function A1(x: f32): f32 { return x + 1.; }
function B1(x: f32): f32 { return x * 3.; }
function UA(x: f32, p: U = true): f32 { return typeof p === 'number' ? x + p : x; }
function UB(x: f32, p: U = false): f32 { return typeof p === 'number' ? x - p : x; }
`;
  const chosen = `n = 0.; const u: f32 | undefined = x > 0. ? 20. : undefined;
const g = x > 1. ? A1 : B1; const h: (x: f32, y?: f32) => f32 = x > 0. ? C : D;`;

  it.each([
    ['a value', 'h(mark(1.), undefined) > 0. && h(mark(1.), u) > 10.'],
    ['a ?:', 'h(mark(1.), undefined) > 0. && h(mark(1.), x > 0. ? 20. : undefined) > 10.'],
    ['a value in a nest', 'h(h(mark(1.), undefined), u) > 10.'],
  ] as const)('does not hand the default of undefined to a later call with %s', (_name, test) => {
    agrees(`${chosen} let i = 0; while (i < 1 && ${test}) { i++; } return f32(i) + n;`, plain);
  });

  it.each([
    ['a call or undefined', 'x > 1. ? g(xs[i]) : undefined'],
    ['an optional result or undefined', 'x > 1. ? maybe(g(xs[i])) : undefined'],
    ['an optional result or a number', 'x > 1. ? maybe(g(xs[i])) : 2.'],
  ] as const)('takes %s that reads a counter with no type', (_name, arg) => {
    const sum = `let t = 0.; let i = 0; while (i < 3) { t += h(1., ${arg}); i++; } return t;`;
    agrees(`${chosen} const xs: array<f32, 3> = [x, 2., 3.]; ${sum}`, plain);
  });

  it.each(['A1(x)', 'g(x)', 'mark(2.)', '(mark(x))', '3.', 'x > 1.'])(
    'takes %s for an optional union',
    (arg) => {
      const held = 'const k: (x: f32, p?: U) => f32 = x > 0. ? UA : UB;';
      agrees(`${chosen} ${held} return k(mark(2.), ${arg}) + n;`, plain);
    },
  );

  it('says once that a name in one arm of a nest is unknown', () => {
    const nested = `${'h(1., x > 1. ? '.repeat(8)}g(missing)${' : undefined)'.repeat(8)}`;
    const source = `"use typeshade"\n${plain}export function f(x: f32): f32 { ${chosen} return ${nested}; }`;
    bothRefuse(source, 'TS8022', 'Unknown identifier "missing".');
  });

  it('names the arguments in a refusal, not the call', () => {
    bothRefuse(
      `"use typeshade"\n${state}function A(y: f32 = n, z: f32 = 1.): f32 { return y - z; }
function B(y: f32 = 5., z: f32 = 2.): f32 { return y * z; }
export function f(x: f32): f32 {
  const h: (y?: f32, z?: f32) => f32 = x > 0. ? A : B; return h(maybe(x), mark(2.)); }`,
      'TS8099',
      'The default of "y" of "A" reads a value that a later argument may change, and it would be ' +
        'read before that argument runs: that is not supported yet (change 0162). Take "maybe(x)" ' +
        'and "mark(2.)" in a const first, in the written order.',
    );
  });
});

describe('a held value that an argument replaces (Rule 7.9)', () => {
  it('calls the function and reads the capture from before the arguments', () => {
    agrees(
      'cur = x > 0. ? made(10.) : other(3.); return cur(swap()) * 1000. + cur(2.);',
      `type Fn = (x: f32) => f32;
let cur: Fn;
function made(c: f32): Fn { return (x: f32): f32 => x + c; }
function other(c: f32): Fn { return (x: f32): f32 => x * c; }
function swap(): f32 { cur = other(100.); return 1.; }
`,
    );
  });
});

describe('a texture that a later argument replaces (Rule 7.9)', () => {
  it('is the one from before that argument, for each function that may be called', () => {
    for (const least of [1, 9])
      agreesWithJavaScript(
        textureKernel(
          `let q = a; const next = (): f32 => { q = b; return 2.; };
const one = (t: RW, x: f32): f32 => rd(t, 0) + x; const other = (t: RW, x: f32): f32 => rd(t, 0) * 10. + x;
out[0] = (n > ${String(least)} ? one : other)(q, next());`,
        ),
      );
  });
});

describe('an array method that is an argument of a held call (Rule 7.9)', () => {
  const HELPERS = `let g: f32 = 1.;
function next(): f32 { g += 1.; return g; }
function logged(v: f32): f32 { console.log(v); return v; }
function one(v: f32, w: f32): f32 { return v + w * 3.; }
function other(v: f32, w: f32): f32 { return v * 2. - w; }`;
  const FOUND = '(xs.some((x) => { console.log(x); return x > 2.; }) ? 2. : 3.)';
  const SUM = 'xs.reduce((s, x) => { g += x; return s + g; }, 0.)';

  it.each([
    ['logs before an argument that logs', `out[0] = v(${FOUND}, logged(1.));`],
    ['logs after an argument that logs', `out[0] = v(logged(1.), ${FOUND});`],
    ['writes what the argument before it reads', `out[0] = v(g, ${SUM});`],
    ['writes what an operator before it reads', `out[0] = v(g * 2., ${SUM});`],
    [
      'writes an element that the argument before it reads',
      'out[0] = 1.; out[1] = v(out[0], xs.reduce((s, x) => { out[0] += x; return s + out[0]; }, 0.));',
    ],
    [
      'writes a local that the argument before it reads',
      'let y = g; out[0] = v(y, xs.reduce((s, x) => { y += x; return s + y; }, 0.)) + y;',
    ],
    [
      'writes what the method before it reads',
      `out[0] = v(xs.reduce((s, x) => s + g * x, 0.), ${SUM});`,
    ],
    ['writes what the statement reads on both sides', `out[0] = g + v(1., ${SUM}) * g;`],
    ['stands in an arm of an outer choice', `out[0] = n > 1 ? v(next(), ${SUM}) : 3.;`],
  ])('runs once, in its place, where it %s', (_form, body) => {
    for (const count of [1, 2, 3])
      agreesWithJavaScript(
        textureKernel(`const v = n > 2 ? one : other; ${body} out[1] += g;`, HELPERS),
        { count },
      );
  });
});
