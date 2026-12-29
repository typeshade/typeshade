// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { keysOf, keyTypeT } from '../key-types.js';
import { asType } from './widen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
function ap(f: Op, a: f32, b: f32) { return f(a, b); }
`;

function agrees(body: string, expected: number[], before = '') {
  const { result } = bothTake(`${head}${before}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a held function of fewer parameters where the type passes more (change 0162)', () => {
  it('is held, handed over and chosen', () => {
    const result = agrees(
      'const f: F = sq; const g: Op = f; return vec4(g(3., 4.), ap(f, 3., 4.), 0., 1.);',
      [9, 9, 0, 1],
    );
    expect(result.wgsl).toContain('c0: _fn_f32_f32_');
    agrees(
      'const f: F = sq; const k = 2.; const g: Op = k > 1. ? f : sq; const h: Op = k > 5. ? f : tw; return vec4(g(3., 4.), h(3., 4.), 0., 1.);',
      [9, 6, 0, 1],
    );
  });
  it('is stored in a field and returned', () => {
    agrees(
      'const f: F = sq; const h: H = { g: f }; return vec4(h.g(4., 1.), mk(f)(5., 1.), 0., 1.);',
      [16, 25, 0, 1],
      'interface H { g: Op }\nfunction mk(f: F): Op { return f; }\n',
    );
  });
  it('is written into an element, and stays refused inside an array literal', () => {
    agrees(
      'const f: F = sq; const a: array<Op, 2> = [sq, tw]; a[1] = f; return vec4(a[1](3., 1.), 0., 0., 1.);',
      [9, 0, 0, 1],
    );
    const halves = bothHalves(
      `${head}@fragment export function fs(): vec4 { const f: F = sq; const a: array<Op, 2> = [f, f]; return vec4(a[1](3., 1.)); }`,
    );
    expect(halves.compiler.length).toBeGreaterThan(0);
    expect(halves.editor.length).toBeGreaterThan(0);
  });
  it('reads a variable at the call, and runs a dropped argument once', () => {
    agrees(
      'let k = 1.; const f: F = (a) => a + k; const g: Op = f; k = 50.; return vec4(g(3., 4.), 0., 0., 1.);',
      [53, 0, 0, 1],
    );
    agrees(
      'let k = 2.; const bump = (): f32 => { k += 1.; return k; }; const f: F = sq; const g: Op = f; const r = g(k, bump()); return vec4(r, k, 0., 1.);',
      [4, 3, 0, 1],
    );
  });
  it('takes no parameter at all, and returns nothing', () => {
    agrees(
      'const z: () => f32 = () => 7.; const g: Op = z; return vec4(g(3., 4.), 0., 0., 1.);',
      [7, 0, 0, 1],
    );
    agrees(
      'let n = 0.; const f: (a: f32) => void = (a) => { n += a; }; const g: (a: f32, b: f32) => void = f; g(3., 9.); g(4., 9.); return vec4(n, 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
});

it('a member that keeps its index in a wider set has the type of that set', () => {
  const [narrow, wide] = [keyTypeT(['a', 'b']), keyTypeT(['a', 'b', 'c'])];
  const value = asType({ op: 'lit', type: narrow, value: 1 }, wide, {} as never);
  expect(value).toMatchObject({ op: 'lit', value: 1 });
  expect(keysOf(value?.type)).toEqual(['a', 'b', 'c']);
});
