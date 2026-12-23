// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitModule } from '../../core/backends/wgsl.js';
import { splitF64 } from '../../core/fp64/df64-lib/split.js';
import { compileModule } from '../../core/oracle.js';
import { fp64Lower } from '../../core/passes/fp64-lower.js';
import { bothTake } from '../../testing/both-halves.js';

const HEAD = `"use typeshade";
const PI: f64 = 3.141592653589793;
const V: vec2f64 = vec2f64(3., 4.);
const F: f32 = 0.1;
`;

const fn = (body: string, params = ''): string =>
  `${HEAD}export function f(${params}): f64 { ${body} }\n`;

const helpersOf = (source: string): readonly string[] => {
  const { result } = bothTake(source);
  return (['float', 'integer'] as const).flatMap((fp64Flavor) =>
    [...emitModule(result.module, { fp64Flavor }).matchAll(/\bfn (df64_\w+)/g)].map((m) => m[1]!),
  );
};

describe('an operation whose operands are all written is a value', () => {
  it.each([
    ['f64(1.) / 3.', 1 / 3],
    ['PI / 180.', Math.PI / 180],
    ['-PI', -Math.PI],
    ['sqrt(f64(3.)) / 2.', Math.sqrt(3) / 2],
    ['f64(2.) ** 0.5', 2 ** 0.5],
    ['f64(7.5) % 2.', 1.5],
    ['length(V)', 5],
    ['dot(V, vec2f64(1., 2.) / 4.)', 2.75],
    ['determinant(mat2<f64>(1., 2., 3., 4.))', -2],
    ['f64(f32(0.1)) * 3.', Math.fround(0.1) * 3],
    ['f64(F) * 3.', Math.fround(0.1) * 3],
    ['Math.expm1(1e-10)', Math.expm1(1e-10)],
    ['f64(1e30) * 1e30 * 1e-30', 1e30 * 1e30 * 1e-30],
  ] as const)('%s', (value, want) => {
    const source = fn(`return ${value};`);
    const { result } = bothTake(source);
    expect(result.eval('f', [])).toBe(want);
    for (const flavor of ['float', 'integer'] as const) {
      const lowered = fp64Lower(result.module, { flavor });
      expect(compileModule(lowered, { precision: 'f32' }).fns.f!()).toEqual(splitF64(want));
    }
    expect(helpersOf(source)).toEqual([]);
  });

  it('a constant of the function counts as written', () => {
    const { result } = bothTake(
      fn('const turn = PI * 2.; const degree = turn / 360.; return x * degree;', 'x: f64'),
    );
    const [hi, lo] = splitF64((Math.PI * 2) / 360);
    expect(result.wgsl).toContain(`let degree = vec2<f32>(${hi}, ${lo});`);
    expect(result.eval('f', [90])).toBe(90 * ((Math.PI * 2) / 360));
  });

  it('the written part of a larger expression is computed, and the rest runs', () => {
    expect(helpersOf(fn('return x * (PI / 180.);', 'x: f64')).filter((h) => /div/.test(h))).toEqual(
      [],
    );
  });

  it('a vector and a matrix are values too', () => {
    const { result } = bothTake(`${HEAD}
export function f(): vec2f64 { return mat2<f64>(1., 2., 3., 4.) * V / 3.; }
`);
    expect(result.eval('f', [])).toEqual([5, 22 / 3]);
    expect(result.wgsl).not.toContain('df64_');
  });
});

describe('what a value cannot stand in for stays an operation', () => {
  const last = (source: string): string => {
    const { result } = bothTake(source);
    const returned = result.module.funcs.at(-1)!.body.at(-1)!;
    return returned.s === 'return' ? returned.expr!.op : returned.s;
  };

  it.each([
    ['past the range', 'return f64(1e30) * 1e30;', ''],
    ['not a number', 'return f64(0.) / 0.;', ''],
    ['a variable', 'let x: f64 = 2.; return x / 3.;', ''],
    ['a constant that reads a parameter', 'const y = x * 2.; return y / 3.;', 'x: f64'],
  ])('%s', (_name, body, params) => {
    expect(last(fn(body, params))).toBe('binop');
  });

  it('a declared function that has the name of a builtin', () => {
    const { result } = bothTake(`"use typeshade";
function sqrt(x: f64): f64 { return x + 1.; }
export function f(): f64 { return sqrt(f64(4.)); }
`);
    expect(result.eval('f', [])).toBe(5);
    expect(result.module.funcs.at(-1)!.body[0]).toMatchObject({ expr: { op: 'call' } });
  });
});

describe('a double past the range narrows at run time', () => {
  it.each(['f32(f64(1e30) * 1e30)', 'f32(sqrt(f64(-1.)))'])('%s has a program', (value) => {
    const { result } = bothTake(`"use typeshade";
export function f(): f32 { return ${value}; }
`);
    expect(result.wgsl).toContain('df64_narrow(');
  });
});
