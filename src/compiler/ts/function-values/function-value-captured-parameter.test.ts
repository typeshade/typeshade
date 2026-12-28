// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
function wrap(f: F): F { return (a: f32) => f(a) + 1.; }
`;

function agrees(body: string, expected: number[], before = '') {
  const { result } = bothTake(`${head}${before}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a parameter of function type that holds a value, captured by a function (change 0162)', () => {
  it('is captured by a returned arrow', () => {
    const result = agrees(
      `const k = 2.; const g: F = sq;
      const h: F = k > 1. ? g : wrap(g); const j: F = k > 5. ? g : wrap(g);
      return vec4(h(3.), j(3.), wrap(g)(3.), 1.);`,
      [9, 10, 10, 1],
    );
    expect(result.wgsl).toContain('switch');
    expect(result.glsl?.fragment).toContain('switch (');
  });
  it('is captured by an arrow that wraps another, and reads variables at the call', () => {
    agrees('const a = wrap(wrap(sq)); return vec4(a(3.), 0., 0., 1.);', [11, 0, 0, 1]);
    agrees(
      'let k = 1.; const g: F = (a) => a + k; const w = wrap(g); k = 50.; return vec4(w(3.), 0., 0., 1.);',
      [54, 0, 0, 1],
    );
    agrees(
      'let g: F = sq; for (let i = 0; i < 3; i++) { g = wrap(g); } return vec4(g(3.), 0., 0., 1.);',
      [12, 0, 0, 1],
    );
  });
  it('is captured twice and handed on', () => {
    agrees(
      'const p: F = sq; const q: F = tw; return vec4(comp(p, q)(3.), comp(q, p)(3.), 0., 1.);',
      [36, 18, 0, 1],
      'function comp(f: F, g: F): F { return (a: f32) => f(g(a)); }\n',
    );
    agrees(
      'const g: F = sq; return vec4(w(g)(3.), 0., 0., 1.);',
      [10, 0, 0, 1],
      'function ap(f: F, x: f32) { return f(x); }\nfunction w(f: F): F { return (a: f32) => ap(f, a) + 1.; }\n',
    );
  });
  it('is captured by a local function that is called, handed over or returned', () => {
    agrees(
      'const g: F = sq; return vec4(called(g), handed(g), returned(g)(3.), 1.);',
      [10, 10, 10, 1],
      `function ap(f: F) { return f(3.); }
function called(f: F): f32 { const h = (a: f32): f32 => f(a) + 1.; return h(3.); }
function handed(f: F): f32 { const h = (a: f32): f32 => f(a) + 1.; return ap(h); }
function returned(f: F): F { const h = (a: f32): f32 => f(a) + 1.; return h; }\n`,
    );
  });
});
