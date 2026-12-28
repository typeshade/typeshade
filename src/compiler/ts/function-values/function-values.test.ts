// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const functions = `function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function inc(a: f32): f32 { return a + 1.; }
`;
const program = (body: string) => `"use typeshade";
${functions}@fragment export function fs(): vec4 { ${body} }
`;

function agrees(body: string, expected: number[]) {
  const { result } = bothTake(program(body));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a function held in a local (proposal 0162)', () => {
  it('holds a function and calls it', () => {
    agrees('const g = sq; return vec4(g(3.), 0., 0., 1.);', [9, 0, 0, 1]);
  });
  it('chooses one of two functions with ?:', () => {
    agrees(
      'const k = 2.; const g = k > 1. ? sq : neg; const h = k < 1. ? sq : neg; return vec4(g(3.), h(3.), 0., 1.);',
      [9, -3, 0, 1],
    );
  });
  it('chooses among three functions', () => {
    agrees(
      'const k = 2.; const g = k > 3. ? sq : k > 1. ? inc : neg; return vec4(g(3.), 0., 0., 1.);',
      [4, 0, 0, 1],
    );
  });
  it('emits a struct and a switch on every target', () => {
    const { result } = bothTake(`"use typeshade";
${functions}@fragment export function fs(uv: location<0, vec2>): vec4 {
  let k = 2.;
  if (uv.x > 0.) { k = 0.; }
  const g = k > 1. ? sq : neg;
  return vec4(g(3.), 0., 0., 1.);
}
`);
    expect(result.wgsl).toContain('switch');
    expect(result.glsl?.fragment).toContain('switch (');
    expect(result.glsl?.fragment).toContain('uint tag');
  });
  it('holds a local function that writes a variable it captures, in a cell (D5)', () => {
    const { result } = bothTake(
      `"use typeshade";
function c(): f32 { let k = 1.; const add = (a: f32): f32 => { k += a; return k; }; const g = add; return g(1.); }
@fragment export function fs(): vec4 { return vec4(c(), 0., 0., 1.); }
`,
    );
    expect(result.wgsl).toContain('var<private> cells_f32');
  });
});
