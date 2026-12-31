// Verifies: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';
import { uninlined } from '../../../core/testing/keep-helpers.js';

const DECLARED = `"use typeshade";
interface P { x: f32 }
class K { a: f32; constructor(a: f32) { this.a = a; } }
let pv = 1.;
function bump(): f32 { pv += 1.; return pv; }
function obj(v: P = { x: 1. }): f32 { v.x += 1.; return v.x; }
function made(v: K = new K(2.)): f32 { v.a += 1.; return v.a; }
function two(a: f32, v: P = { x: 1. }, w: P = { x: 3. }): f32 { v.x += a; w.x += a; return v.x * 10. + w.x; }
function reads(a: f32, v: K = new K(pv)): f32 { v.a += 10.; return v.a + a; }
function inner(v: P): f32 { v.x += 1.; return v.x; }
function passes(v: P = { x: 1. }): f32 { return inner(v) + v.x; }
`;

const program = (body: string): string => `${DECLARED}export function f(x: f32): f32 { ${body} }\n`;

describe('a function that writes a parameter gets a new object for the default', () => {
  it.each([
    ['an object literal, new for each call', 'return obj() + obj() * 10.;', 22],
    ['a class', 'return made() + made(new K(x));', 8],
    ['undefined for the argument', 'return obj(undefined);', 2],
    ['undefined before an object', 'return two(1., undefined, { x: x });', 25],
    ['two defaults', 'return two(1.);', 24],
    ['a default that reads what an argument wrote', 'return reads(bump());', 14],
    ['the arguments of the call after it', 'return reads(1.) + reads(bump(), new K(5.));', 29],
    ['a function that hands the object on', 'return passes();', 4],
    ['one arm of a choice', 'return x > 0. ? obj() : 3.;', 2],
    ['the right side of &&', 'return x > 0. && obj() > 1. ? 1. : 0.;', 1],
    ['the body of a loop', 'let s = 0.; for (let i = 0; i < 3; i++) { s += obj(); } return s;', 6],
    ['the test of a loop', 'let s = 0.; while (s + obj() < 5.) { s += 1.; } return s;', 3],
    ['a statement of its own', 'obj(); return 7.;', 7],
  ])('%s', (_, body, want) => {
    takesAsTypeScript(program(body), 'f', [4], want);
  });

  it('gives a list too', () => {
    const { result } = bothTake(
      `"use typeshade";
function d(v: array<f32, 2> = [1., 2.]): f32 { v[0] += 1.; return v[0] + v[1]; }
export function f(): f32 { return d() + d(); }`,
    );
    expect(result.diagnostics).toEqual([]);
  });
});

describe('the shader hands the function a variable that holds the default', () => {
  it.each([
    ['an object', 'interface P { x: f32 }', 'P = { x: 1. }', 'v.x += 1.; return v.x;'],
    ['a list', '', 'array<f32, 2> = [1., 2.]', 'v[0] += 1.; return v[0];'],
    ['a class', 'class P { x: f32 = 1.; }', 'P = new P()', 'v.x += 1.; return v.x;'],
  ])('%s', (_, head, parameter, body) => {
    const source = `"use typeshade";
${head}
function d(v: ${parameter}): f32 { ${body} }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(d()); }`;
    const { wgsl, glsl } = uninlined(() => bothTake(source)).result;
    expect(wgsl).toContain('d(&_arg)');
    expect(wgsl).not.toMatch(/d\(&\w+[<(]/);
    expect(glsl!.fragment).not.toMatch(/ d\(\w+(\[2\])?\(/);
  });
});

it('a parameter that the function only reads takes the value itself', () => {
  const { wgsl } = uninlined(() =>
    bothTake(`"use typeshade";
interface P { x: f32 }
function d(v: P = { x: 1. }): f32 { return v.x; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(d()); }`),
  ).result;
  expect(wgsl).not.toContain('_arg');
});

describe('a default that names an object', () => {
  const calls = (head: string, value: string): string =>
    `"use typeshade";
interface P { x: f32 }
let pv = 1.;
${head}
function d(v: P = ${value}): f32 { v.x += 1.; return v.x; }
export function f(x: f32): f32 { return d() + d() * 10.; }
`;

  it.each([
    ['a module variable is the object that each call writes', 'let m: P = { x: 1. };', 'm', 32],
    [
      'a field of a module variable is that object too',
      'interface H { p: P }\nlet h: H = { p: { x: 1. } };',
      'h.p',
      32,
    ],
    [
      'a function that makes an object gives a new one',
      'function get(): P { return { x: 1. }; }',
      'get()',
      22,
    ],
  ])('%s', (_, head, value, want) => {
    takesAsTypeScript(calls(head, value), 'f', [0], want);
  });

  it.each([
    ['a module const', 'const m: P = { x: 1. };', 'm'],
    ['a choice of an object', 'let m: P = { x: 1. };', 'pv > 0. ? m : { x: 5. }'],
    [
      'a function that gives an object',
      'let m: P = { x: 1. };\nfunction get(): P { return m; }',
      'get()',
    ],
  ])('%s is refused where the function writes it', (_, head, value) => {
    const refused =
      `typeshade TS8073: "d" writes its parameter "v", the caller's object (v: P), and its ` +
      `default "${value}" may be an object that already has a name, which is not supported yet ` +
      `(change 0142, stage 2). Pass the object by its name.`;
    const halves = bothHalves(calls(head, value));
    expect(new Set(halves.compiler)).toEqual(new Set([refused]));
    expect(new Set(halves.editor)).toEqual(new Set([refused]));
  });
});

const STATE = `"use typeshade";
interface Q { y: f32 }
interface P { x: f32 }
interface N { q: Q }
class K { x: f32; constructor(x: f32) { this.x = x; } }
let n: f32 = 1.;
let m: Q = { y: 1. };
let p: P = { x: 1. };
let nest: N = { q: { y: 1. } };
let list: array<f32, 2> = [1., 2.];
function up(): f32 { n += 4.; p.x += 3.; m.y += 2.; list[0] += 1.; return 1.; }
function make(): P { return { x: n }; }
`;
const RESET = 'n = 1.; m = { y: 1. }; p = { x: 1. }; nest = { q: { y: 1. } }; list = [1., 2.];';
const LEFT = ' + n * 0.5 + m.y * 0.25 + p.x * 0.125 + nest.q.y * 0.0625 + list[0] * 0.03125';
const stated = (declared: string, call: string): string =>
  `${STATE}${declared}\nexport function f(x: f32): f32 { ${RESET} const r = ${call}; return r${LEFT}; }\n`;

const NEW_OBJECTS = [
  ['a literal', 'P', '{ x: n }', '.x'],
  ['a literal of constants', 'P', '{ x: 1. }', '.x'],
  ['a list', 'array<f32, 2>', '[n, 2.]', '[0]'],
  ['a class', 'K', 'new K(n)', '.x'],
  ['a nested literal', 'N', '{ q: { y: n } }', '.q.y'],
  ['a spread', 'P', '{ ...p }', '.x'],
  ['a copy', 'P', 'structuredClone(p)', '.x'],
  ['a copy of a nested object', 'N', 'structuredClone(nest)', '.q.y'],
  ['a part of a copy', 'Q', 'structuredClone(nest).q', '.y'],
  ['a literal that holds a copy', 'N', '{ q: structuredClone(m) }', '.q.y'],
  ['a slice', 'array<f32, 2>', 'list.slice()', '[0]'],
  ['a call', 'P', 'make()', '.x'],
  ['a choice', 'P', 'n > 2. ? { x: 7. } : { x: n }', '.x'],
] as const;

const CALLS = [
  ['left out', 'd(1.)'],
  ['undefined before an argument that writes', 'd(1., undefined, up())'],
  ['undefined after an argument that writes', 'd(up(), undefined)'],
  ['two undefined', 'd(1., undefined, undefined, undefined)'],
  ['two calls', 'd(1.) + d(n)'],
  ['a call in a call', 'd(d(1.))'],
] as const;

describe('each call and each parameter has a new object, made after the last argument', () => {
  describe.each(NEW_OBJECTS)('%s', (_, type, value, part) => {
    const declared =
      `function d(e: f32, v: ${type} = ${value}, w: f32 = 0., u: ${type} = ${value}): f32 ` +
      `{ v${part} += 1.; u${part} += 2.; return e + v${part} * 10. + u${part} * 100. + w * 1000.; }`;
    it.each(CALLS)('%s', (_, call) => {
      const source = stated(declared, call);
      takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
    });
  });

  it.each([
    [
      'the test of a loop',
      'let s = 0.; while (s + d(undefined, up()) < 40.) { s += 1.; } return s + n;',
    ],
    [
      'the step of a loop',
      'let s = 0.; for (let i = 0.; i < 20.; i += d(undefined, up())) { s += 1.; } return s;',
    ],
    [
      'the scrutinee of a switch',
      'switch (i32(d(undefined, up()))) { case 7: return 70.; default: return 1.; }',
    ],
    ['the right side of &&', 'return x > 0. && d(undefined, up()) > 2. ? n : 0.;'],
  ])('%s', (_, body) => {
    const source =
      `${STATE}function d(v: P = { x: n }, e: f32 = 0.): f32 { v.x += 1.; return v.x + e; }\n` +
      `export function f(x: f32): f32 { ${RESET} ${body} }\n`;
    takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
  });

  it('defaults that write run in the order of the parameters', () => {
    const source =
      `${STATE}function b(): f32 { n += 1.; return n; }\n` +
      'function d(a: P = { x: b() }, e: f32 = b(), c: P = { x: b() }): f32 ' +
      '{ a.x += 1.; c.x += 1.; return a.x + e * 10. + c.x * 100.; }\n' +
      `export function f(x: f32): f32 { ${RESET} return d(undefined, undefined, undefined) + d(); }\n`;
    takesAsTypeScript(source, 'f', [1], 1399);
  });
});

describe('a default that puts an object with a name in a new one', () => {
  const second = (held: string): readonly string[] => [
    `"${held}" already has a name, and this default gives it a second place. One ` +
      'object under two names is not supported yet (change 0142, stage 3). Build a new object for ' +
      'the second place.',
  ];

  it.each([
    ['a field', 'N', '{ q: m }', '.q.y', 'm'],
    ['an element', 'array<Q, 1>', '[m]', '[0].y', 'm'],
    ['a spread of an object that holds one', 'N', '{ ...nest }', '.q.y', 'nest'],
  ])('%s is refused where the function writes it', (_, type, value, part, held) => {
    const declared = `function d(v: ${type} = ${value}): f32 { v${part} += 1.; return v${part}; }`;
    bothRefuse(stated(declared, 'd()'), 'TS8099', second(held));
  });

  it.each([
    ['the body', 'function d(v: N = { q: m }): f32 { m.y = 5.; return v.q.y; }', 'd()'],
    [
      'a function that it calls',
      'function d(v: N = { q: m }): f32 { return up() + v.q.y; }',
      'd()',
    ],
    [
      'a later default',
      'function d(v: N = { q: m }, e: f32 = up()): f32 { return v.q.y + e; }',
      'd()',
    ],
    [
      'a function that it takes',
      'function d(h: () => f32, v: N = { q: m }): f32 { return h() + v.q.y; }',
      'd(() => up())',
    ],
    [
      'another parameter',
      'function d(a: Q, v: N = { q: m }): f32 { a.y += 1.; return v.q.y; }',
      'd(m)',
    ],
    [
      'a method',
      'class M { z: f32 = 0.; g(v: N = { q: m }): f32 { m.y = 5.; return v.q.y + this.z; } }',
      'new M().g()',
    ],
    [
      'a constructor',
      'class B { r: f32; constructor(v: N = { q: m }) { m.y = 7.; this.r = v.q.y; } }',
      'new B().r',
    ],
    [
      'a generic function',
      'function d<T extends f32>(k: T, v: N = { q: m }): f32 { m.y = 7.; return v.q.y + k; }',
      'd(1.)',
    ],
  ])('is refused where %s writes the object by its other name', (_, declared, call) => {
    bothRefuse(stated(declared, call), 'TS8099', second('m'));
  });

  it.each([
    ['nothing in the function writes such an object', 'd() + up()'],
    ['an argument writes it before the default is made', 'd(undefined, up())'],
  ])('is taken where %s', (_, call) => {
    const source = stated(
      'function d(v: N = { q: m }, e: f32 = 0.): f32 { return v.q.y + e * 10.; }',
      call,
    );
    takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
  });
});

describe('a default that is a resource', () => {
  const shader = (declared: string, value: string): string =>
    `"use typeshade";
interface P { x: f32 }
${declared}
function d(v: P = ${value}): f32 { v.x += 1.; return v.x; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(d()); }`;
  const refused = (rest: string): readonly string[] => [
    `"d" writes its parameter "v", the caller's object (v: P), and its default is ` +
      `of "u", a read-only resource.${rest}`,
  ];

  it('is refused where it is read-only and the function writes it', () => {
    bothRefuse(shader('const u = uniform<P>(0, 0);', 'u'), 'TS8073', refused(''));
    bothRefuse(
      shader('const u = storage<P, "read">(0, 0);', 'u'),
      'TS8073',
      refused(' Write "const u = storage<P, "read_write">(0, 0)" to write to it.'),
    );
  });

  it('is written where it is storage, and a copy of it is a new object', () => {
    expect(
      bothTake(shader('const u = storage<P>(0, 0);', 'u'), {
        allowedWarnings: ['Backend emit failed'],
      }).result.wgsl,
    ).toContain('var<storage, read_write> u');
    bothTake(shader('const u = uniform<P>(0, 0);', 'structuredClone(u)'));
  });
});
