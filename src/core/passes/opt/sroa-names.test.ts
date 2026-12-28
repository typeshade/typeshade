// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../oracle.js';
import type { ModuleDecl } from '../../ir/index.js';
import { splitLocalArrays } from './sroa.js';
import { fixpoint } from './optimize.js';

const DECLARATIONS = [
  ['a uniform', 'declare const xs_0: uniform<f32>;'],
  ['a module variable', 'let xs_0: f32 = 0.5;'],
  ['a constant', 'const xs_0: f32 = 0.5;'],
  ['an override', 'const xs_0: override<f32> = 0.5;'],
] as const;

const fragment = (declaration: string): string => `"use typeshade";
${declaration}
@fragment export function fs(pos: builtin<"position">): vec4f {
  let xs: array<f32, 2> = [pos.x, pos.y];
  for (let i = 0; i < 2; i++) { xs[i] = xs[i] * 2.; }
  return vec4f(xs[0], xs[1], xs_0, 1.);
}
`;

const localsOf = (text: string): string[] =>
  [...text.matchAll(/^ {2}(?:var|let|float) (\w+)/gmu)].map((m) => m[1]!);

describe('a local of a split array takes no name of the module (#3225)', () => {
  it.each(DECLARATIONS)('%s named like an element is read, on both targets', (_, declaration) => {
    const { result } = bothTake(fragment(declaration));
    const wgsl = result.wgsl!;
    expect(localsOf(wgsl)).toEqual(['xs_0_e', 'xs_1']);
    expect(wgsl).toContain('return vec4<f32>(xs_0_e, xs_1, xs_0, 1.0);');
    const glsl = result.glsl!.fragment;
    const read = /_ret = vec4\(xs_0_e, xs_1, ([\w.]+), 1\.0\);/u.exec(glsl)?.[1];
    expect(read).toBeDefined();
    expect(localsOf(glsl)).not.toContain(read!.split('.')[0]!);
  });

  it.each([
    [
      'a parameter of an entry has the name of a constant',
      `const xs_0: f32 = 0.5;
function g(a: f32): f32 {
  let xs: array<f32, 2> = [a, a];
  for (let i = 0; i < 40; i++) { xs[0] += cos(xs[1]); xs[1] += sin(xs[0]); }
  return xs[0] + xs_0;
}
@fragment export function fs(xs_0: builtin<"position">): vec4f { return vec4f(g(xs_0.x)); }`,
    ],
    [
      'a varying has the name of a uniform',
      `declare const xs_0: uniform<f32>;
class V { p: builtin<"position">; xs_0: location<0, f32>; }
@vertex export function vs(i: builtin<"vertex_index">): V {
  let xs: array<f32, 2> = [f32(i), 1.];
  xs[0] += 1.;
  xs[1] += xs[0];
  const v = new V();
  v.p = vec4f(xs[0], xs[1], 0., 1.);
  v.xs_0 = 1.;
  return v;
}
@fragment export function fs(v: V): vec4f { return vec4f(v.xs_0, xs_0, 0., 1.); }`,
    ],
  ])('%s, and both targets still take the program', (_, program) => {
    const { result } = bothTake(`"use typeshade";\n${program}\n`);
    expect(result.wgsl).toMatch(/\bxs_0_e\b/u);
    expect(result.glsl!.fragment).toContain('void main()');
  });

  it('a helper function named like an element is still called', () => {
    const { result } = bothTake(`"use typeshade";
function xs_0(v: f32): f32 { let s = v; for (let i = 0; i < 40; i++) { s = sin(s) + v; } return s; }
@fragment export function fs(pos: builtin<"position">): vec4f {
  let xs: array<f32, 2> = [pos.x, pos.y];
  xs[0] += 1.;
  return vec4f(xs[0], xs[1], xs_0(pos.x), 1.);
}
`);
    expect(result.wgsl).toContain('xs_0(pos.x)');
    expect(localsOf(result.wgsl!)).not.toContain('xs_0');
  });

  it('the values are the ones of the program before the split', () => {
    const { result } = bothTake(`"use typeshade";
let xs_0: f32 = 0.5;
export function f(a: f32, b: f32): f32 {
  let xs: array<f32, 2> = [a, b];
  xs[0] += 1.;
  xs_0 += xs[1];
  return xs[0] * 100. + xs_0;
}
`);
    const run = (m: ModuleDecl): unknown =>
      (compileModule(m).fns.f as (...a: number[]) => unknown)(2, 3);
    expect(run(result.module)).toBe(303.5);
    expect(run(splitLocalArrays(result.module))).toBe(303.5);
    expect(run(fixpoint(result.module))).toBe(303.5);
  });

  it('an array beside no such name keeps the short names', () => {
    const { result } = bothTake(
      fragment('declare const xs_0: uniform<f32>;').replaceAll('xs_0', 'gain'),
    );
    expect(localsOf(result.wgsl!)).toEqual(['xs_0', 'xs_1']);
  });
});
