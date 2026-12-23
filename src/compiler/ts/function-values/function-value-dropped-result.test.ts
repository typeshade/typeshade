// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
function pick(k: f32): F { return k > 1. ? sq : tw; }
`;

function agrees(body: string, expected: number[]) {
  const { result } = bothTake(`${head}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a held call whose result is dropped, with several candidates (change 0162)', () => {
  it('runs as a statement', () => {
    agrees('const q = pick(2.); q(1.); return vec4(q(3.), 0., 0., 1.);', [9, 0, 0, 1]);
    agrees('pick(2.)(1.); return vec4(1.);', [1, 1, 1, 1]);
  });
  it('runs its effects and lowers its arguments inside each arm', () => {
    const result = agrees(
      `let n = 0.;
      const bump = (): f32 => { n += 1.; return n; };
      const up = (a: f32) => { n += a * 10.; return n; };
      const down = (a: f32) => { n += a * 100.; return n; };
      const k = 2.; const q: F = k > 1. ? up : down;
      q(bump()); return vec4(n, 0., 0., 1.);`,
      [11, 0, 0, 1],
    );
    expect(result.wgsl).toContain('switch');
    expect(result.glsl?.fragment).toContain('switch (');
  });
  it('runs in the update of a loop', () => {
    agrees(
      `let n = 0.;
      const up = (a: f32) => { n += a; return n; };
      const dn = (a: f32) => { n += a * 2.; return n; };
      const q: F = n > 1. ? dn : up;
      for (let i = 0; i < 3; q(1.)) { i++; }
      return vec4(n);`,
      [3, 3, 3, 3],
    );
  });
});

describe('the arguments of a dropped held call', () => {
  it('are evaluated once, where one is a call of a held function', () => {
    agrees(
      `let n = 0.;
      const bump = (): f32 => { n += 1.; return n; };
      const id = (a: f32) => a;
      const r: F = n > 5. ? tw : id;
      const q = pick(2.);
      q(r(bump())); return vec4(n, 0., 0., 1.);`,
      [1, 0, 0, 1],
    );
  });
});
