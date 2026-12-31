// Verifies: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';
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
