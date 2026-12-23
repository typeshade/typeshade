// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
function ap(f: Op): f32 { return f(3., 4.); }
`;

function agrees(body: string, expected: number[], before = '') {
  const { result } = bothTake(`${head}${before}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a function of fewer parameters where the type passes more (change 0162, part 2g)', () => {
  it('is held under the wider type', () => {
    agrees('const g: Op = sq; return vec4(g(3., 4.), 0., 0., 1.);', [9, 0, 0, 1]);
  });
  it('is handed to a parameter of the wider type', () => {
    agrees('return vec4(ap(sq), ap(tw), 0., 1.);', [9, 6, 0, 1]);
  });
  it('is stored in a field and an element, returned and chosen', () => {
    agrees(
      `const a: array<Op, 2> = [sq, tw]; const h: H = { g: tw }; const k = 2.;
      const c: Op = k > 1. ? sq : tw;
      return vec4(a[1](3., 1.) + h.g(4., 1.), mk()(5., 1.), c(3., 0.), 1.);`,
      [14, 25, 9, 1],
      'interface H { g: Op } function mk(): Op { return sq; }\n',
    );
  });
  it('evaluates the argument it drops once, in written order', () => {
    const effect = `let k = 2.; const bump = (): f32 => { k += 1.; return k; };`;
    agrees(
      `${effect} const g: Op = sq; const r = g(k, bump()); return vec4(r, k, 0., 1.);`,
      [4, 3, 0, 1],
    );
    agrees(
      'return vec4(run(sq, 2.), 0., 0., 1.);',
      [403, 0, 0, 1],
      `function run(f: Op, n: f32): f32 { let k = n;
  const bump = (): f32 => { k += 1.; return k; };
  const r = f(k, bump());
  return r * 100. + k; }\n`,
    );
  });
  it('reads what a local function captures, under names of its own', () => {
    agrees(
      `const k = 7.; const a = 8.; const h = (a: f32) => a + k; const f = (k2: f32) => k2 + k + a;
      const one: Op = h; const two: Op = f; const zero = () => 1.; const z: F = zero;
      return vec4(one(1., 2.), two(1., 2.), z(5.), 1.);`,
      [8, 16, 1, 1],
    );
  });
  it('emits a switch on every target', () => {
    const result = agrees(
      `const k = 2.; const g: Op = k > 1. ? sq : tw; return vec4(g(3., 4.), 0., 0., 1.);`,
      [9, 0, 0, 1],
    );
    expect(result.wgsl).toContain('switch');
    expect(result.glsl?.fragment).toContain('switch (');
  });
});
