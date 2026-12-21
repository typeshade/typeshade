// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
interface P { x: f32 }
function add(p: P, a: f32): void { p.x += a; }
function sub(p: P, a: f32): void { p.x -= a; }
function noop(p: P, a: f32): void { }
function run(g: (p: P, a: f32) => void): f32 { const p: P = { x: 1. }; g(p, 3.); return p.x; }
interface Op { f: (p: P, a: f32) => void }
function pick(k: f32): (p: P, a: f32) => void { return k > 1. ? add : sub; }
function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
`;

function agrees(body: string, expected: number[]) {
  const { result } = bothTake(`${head}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a void function is a function value (proposal 0162, D3)', () => {
  it('is held and called as a statement', () => {
    agrees(
      'const p: P = { x: 1. }; const g = add; g(p, 2.); return vec4(p.x, 0., 0., 1.);',
      [3, 0, 0, 1],
    );
  });
  it('is chosen at run time and called', () => {
    agrees(
      'const p: P = { x: 1. }; const q: P = { x: 1. }; const k = 2.; const g = k > 1. ? add : sub; const h = k < 1. ? add : sub; g(p, 2.); h(q, 2.); return vec4(p.x, q.x, 0., 1.);',
      [3, -1, 0, 1],
    );
  });
  it('is returned and called at once', () => {
    agrees(
      'const p: P = { x: 1. }; pick(2.)(p, 5.); pick(0.)(p, 1.); return vec4(p.x, 0., 0., 1.);',
      [5, 0, 0, 1],
    );
  });
  it('is handed to a parameter of function type', () => {
    agrees('return vec4(run(sub), run(pick(2.)), 0., 1.);', [-2, 4, 0, 1]);
  });
  it('is the one member of its set', () => {
    agrees(
      'const p: P = { x: 1. }; const g = noop; g(p, 2.); return vec4(p.x, 0., 0., 1.);',
      [1, 0, 0, 1],
    );
  });
  it('is a written arrow function in a field', () => {
    agrees(
      'const p: P = { x: 1. }; const o: Op = { f: (q, a) => { } }; o.f(p, 4.); return vec4(p.x, 0., 0., 1.);',
      [1, 0, 0, 1],
    );
  });
  it('emits a switch of statements on every target', () => {
    const result = agrees(
      'const p: P = { x: 1. }; const g = 2. > 1. ? add : sub; g(p, 2.); return vec4(p.x, 0., 0., 1.);',
      [3, 0, 0, 1],
    );
    expect(result.wgsl).toContain('switch');
    expect(result.glsl?.fragment).toContain('switch (');
  });
});

describe('the refusals of proposal 0162 carry their sentences (D6)', () => {
  const frag = (body: string) => `${head}@fragment export function fs(): vec4 { ${body} }`;
  const equality = (op: string) =>
    `Cannot ${op} (p1: f32) => f32: comparing function values is not supported yet (change 0162: a later proposal defines the identity of a closure and its equality). Compare a field the functions share, or the tags the program holds.`;
  it('refuses === of two function values', () => {
    bothRefuse(
      frag('const g = sq; const h = neg; return vec4(g === h ? 1. : 0.);'),
      'TS8002',
      equality('==='),
    );
  });
  it('refuses !== of two function values', () => {
    bothRefuse(frag('const g = sq; return vec4(g !== sq ? 1. : 0.);'), 'TS8002', equality('!=='));
  });
  const binding = (path: string, shown: string) =>
    `"${path}" is a function value ("${shown}"), and a function value in a binding, an entry's input or output or a kernel function's input or output is not supported yet: the host layout of a tag and its captures is not written (change 0162). Branch on a u32 the host passes.`;
  it('refuses a function value in a binding', () => {
    bothRefuse(
      `${head}declare const u: uniform<(a: f32) => f32>;
@fragment export function fs(): vec4 { return vec4(u(1.)); }`,
      'TS8002',
      binding('u', '(p1: f32) => f32'),
    );
  });
  it('refuses a function value in a field of a binding', () => {
    bothRefuse(
      `${head}interface Q { f: (a: f32) => f32 }
declare const u: uniform<Q>;
@fragment export function fs(): vec4 { return vec4(u.f(1.)); }`,
      'TS8002',
      binding('Q.f', '(p1: f32) => f32'),
    );
  });
});
