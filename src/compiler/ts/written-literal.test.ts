// Verifies: Rule 5.2 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 5.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { f64T, type ModuleDecl } from '../../core/ir/index.js';
import { fp64Lower } from '../../core/passes/fp64-lower.js';
import { fromWords } from '../../core/testing/f64-forms/form.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const emulated = (module: ModuleDecl): number => {
  const { fns } = compileModuleJs(fp64Lower(module), { precision: 'f32' });
  return Number(fromWords(f64T, (fns as Record<string, () => unknown>)['k']!())[0]);
};

const local = (init: string, before = ''): string =>
  `"use typeshade";\nexport function k(): f64 {\n  ${before}\n  const r: f64 = ${init};\n  return r;\n}\n`;
const returned = (init: string, before = ''): string =>
  `"use typeshade";\nexport function k(): f64 {\n  ${before}\n  return ${init};\n}\n`;
const cast = (init: string, before = ''): string => returned(`f64(${init})`, before);
const constant = (init: string, before = ''): string =>
  `"use typeshade";\n${before}\nconst K: f64 = ${init};\nexport function k(): f64 { return K; }\n`;

const WRITTEN: readonly (readonly [init: string, want: number, before: string])[] = [
  ['0.1 + 0.2', 0.1 + 0.2, ''],
  ['Math.PI / 180', Math.PI / 180, ''],
  ['-sin(0.1)', -Math.sin(0.1), ''],
  ['7 / 2 * sin(0.1)', 3.5 * Math.sin(0.1), ''],
  ['(sqrt(2) + 1) / 2', (Math.SQRT2 + 1) / 2, ''],
  ['2 ** 0.5 + 0.1', 2 ** 0.5 + 0.1, ''],
  ['Math.max(1, 2)', 2, ''],
  ['atan(0.1, 0.2)', Math.atan2(0.1, 0.2), ''],
  ['ldexp(0.1, 3)', 0.8, ''],
  ['Math.log10(2)', Math.log10(2), ''],
  ['Math.expm1(1e-10)', Math.expm1(1e-10), ''],
  ['Math.log1p(1e-10)', Math.log1p(1e-10), ''],
  ['Math.cbrt(0.1)', Math.cbrt(0.1), ''],
  ['Math.hypot(0.1, 0.2, 0.3)', Math.hypot(0.1, 0.2, 0.3), ''],
  ['1 / Math.log10(2)', 1 / Math.log10(2), ''],
  ['-sin(A) * 2', -2 * Math.sin(0.1), 'const A = 0.1;'],
  ['ldexp(0.1, N) + N', 3.8, 'const N = 3;'],
];

describe('an expression of written numbers where an f64 is due', () => {
  for (const [place, source] of Object.entries({ local, returned, cast, constant })) {
    it.each([...WRITTEN])(`is computed as TypeScript does (${place}): %s`, (init, want, before) => {
      const { result } = bothTake(source(init, before));
      const error = (got: number): number => Math.abs(got - want) / Math.abs(want);
      expect(error(result.eval('k', []) as number)).toBeLessThanOrEqual(2 ** -50);
      expect(error(emulated(result.module))).toBeLessThanOrEqual(2 ** -42);
    });
  }

  it('is computed as a double beside an f64 too', () => {
    const { result } = bothTake(
      `"use typeshade";\nexport function k(x: f64): f64 { return x * -Math.expm1(1e-10); }\n`,
    );
    expect(result.eval('k', [3])).toBeCloseTo(-3 * Math.expm1(1e-10), 24);
  });
});

describe('an expression that states an f32', () => {
  it.each([
    ['f32(0.1)'],
    ['f32(0.1) * 2'],
    ['-f32(0.1)'],
    ['sin(f32(0.1))'],
    ['sin(0.1) + f32(0.1)'],
    ['length(vec2(3, 4))'],
  ])('is not read as a double: %s', (init) => {
    bothRefuse(
      local(init),
      'TS8003',
      'Type mismatch: cannot let/const r f64 and f32. An f32 is not widened here; convert it with f64(x).',
    );
    bothRefuse(
      constant(init),
      'TS8003',
      'Module const "K" is f64, but its initializer is f32. ' +
        'Cast it, e.g. f64(...), or change the annotation.',
    );
  });

  it.each([
    ['f32(0.1)', Math.fround(0.1)],
    ['f32(0.1) * 2', Math.fround(0.1) * 2],
    ['-f32(0.1)', -Math.fround(0.1)],
    ['f32(true)', 1],
  ])('is widened by f64(), and not read again as a double: %s', (init, want) => {
    for (const source of [returned, constant]) {
      expect(emulated(bothTake(source(`f64(${init})`)).result.module)).toBe(want);
    }
  });
});

describe('a number that f64() converts, in a compound assignment (Rule 5.3)', () => {
  const program = (start: string, step: string): string => `"use typeshade";
export function k(y: f32, n: i32, v: vec2): f64 {
  let q = ${start};
  ${step};
  return f64(q);
}
`;

  it.each(['q += f64(0.1)', 'q += (f64(0.1))', 'q -= -f64(0.1)', 'q += f64(0.1) as f64'])(
    'makes a value with no written type a double: %s',
    (step) => {
      const halves = bothTake(program('0', step));
      expect(halves.hover('q = 0')).toContain('let q: f64');
      expect(halves.result.eval('k', [])).toBe(0.1);
      expect(emulated(halves.result.module)).toBeCloseTo(0.1, 14);
    },
  );

  it.each([
    ['y', 'q += f64(0.1)', '+= f32 and f64'],
    ['0.', 'q += f64(3.)', '+= f32 and f64'],
    ['v', 'q.x *= (f64(0.1))', '*= f32 and f64'],
  ])('is not narrowed to an f32: let q = %s; %s', (start, step, types) => {
    const source = program(start, step).replace('f64(q)', start === 'v' ? 'f64(q.x)' : 'f64(q)');
    bothRefuse(
      source,
      'TS8003',
      `Type mismatch: cannot ${types}. A double is not narrowed to an f32; convert the value with f32(x).`,
    );
  });

  it('is not read as an i32', () => {
    bothRefuse(
      program('n', 'q += f64(3.)'),
      'TS8003',
      'Type mismatch: cannot += i32 and f64 — no implicit int/float conversion. ' +
        'Cast explicitly: f64(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });
});
