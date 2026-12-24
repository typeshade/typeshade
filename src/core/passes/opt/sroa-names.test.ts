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
    expect(localsOf(wgsl)).toEqual(['xs_0_', 'xs_1']);
    expect(wgsl).toContain('return vec4<f32>(xs_0_, xs_1, xs_0, 1.0);');
    const glsl = result.glsl!.fragment;
    const read = /_ret = vec4\(xs_0_, xs_1, ([\w.]+), 1\.0\);/u.exec(glsl)?.[1];
    expect(read).toBeDefined();
    expect(localsOf(glsl)).not.toContain(read!.split('.')[0]!);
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
