// Verifies: Rule 1.3 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { compileModule } from '../../core/oracle.js';
import { buildGlCompute } from '../../core/passes/gl-compute.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { bothTake } from '../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const X = 'const x: f32 = 16777217.; ';
const LET_X = 'let _c1 = 16777217.0; ';

const read = (body: string, result = 'i32') =>
  bothTake(`"use typeshade";\nexport function t(f: f32): ${result} {\n  ${body}\n}\n`).result;

const emitted = (body: string, level: OptLevel = 'O1', result?: string): string => {
  const wgsl = emitModuleAt(read(body, result).module, level);
  return wgsl
    .slice(wgsl.indexOf('{') + 1, wgsl.lastIndexOf('}'))
    .replace(/\s+/g, ' ')
    .trim();
};

const valuesAt = (body: string): unknown[] => {
  const { module } = read(body);
  return LEVELS.map((level) =>
    compileModule(optimizeAt(module, level), { precision: 'f32' }).fns.t!(1),
  );
};

describe('a declared f32 keeps its value where its literal moves into a use (#2711)', () => {
  it.each([
    [`${X}return i32(x);`, `${LET_X}return i32(_c1);`, 16777216],
    [`${X}return i32(x - 16777216.);`, `${LET_X}return i32((_c1 - 16777216.0));`, 0],
    [`${X}return i32(floor(x));`, `${LET_X}return i32(floor(_c1));`, 16777216],
    [`${X}return i32(-x);`, `${LET_X}return i32((-_c1));`, -16777216],
    [`${X}return i32(ldexp(x, 0));`, `${LET_X}return i32(ldexp(_c1, 0));`, 16777216],
    [
      `${X}const n: i32 = 3; return i32(n > 2 ? x : 1.);`,
      `${LET_X}return i32(select(1.0, _c1, (3 > 2)));`,
      16777216,
    ],
    [
      'const x: f32 = 0.13; return i32(x * 900.);',
      'let _c1 = 0.13; return i32((_c1 * 900.0));',
      116,
    ],
    [
      'const x: f32 = 0.1; const y: f32 = 0.10000000001; return x == y ? 1 : 0;',
      'let _c1 = 0.1; let _c2 = 0.10000000001; return select(0, 1, (_c1 == _c2));',
      1,
    ],
    [
      'const x: f32 = 4294967295.; return i32(u32(x) - 4294967040);',
      'let _c1 = 4294967295.0; return i32((u32(_c1) - 4294967040u));',
      0,
    ],
  ])('%s', (body, wgsl, value) => {
    expect(emitted(body)).toBe(wgsl);
    expect(valuesAt(body)).toEqual([value, value, value]);
  });

  it('makes no overflow that Tint refuses when it creates the shader', () => {
    const body =
      'const x: f32 = 3e38; const y: f32 = 2.; return i32(min((sqrt(y) > 1. ? x : 1.) * 10., 5.));';
    expect(emitted(body)).toContain('select(1.0, _c');
    expect(valuesAt(body)).toEqual([5, 5, 5]);
  });

  it('binds a literal once in a function', () => {
    expect(emitted(`${X}return i32(x) + i32(x + 2.);`).match(/let _c/g)).toHaveLength(1);
  });

  it('leaves a tree whose value f64 and f32 give alike', () => {
    expect(emitted('const x: f32 = 2.5; return i32(x * 2.);')).toBe('return i32((2.5 * 2.0));');
    expect(emitted('const x: f32 = 0.1; return x * 2.;', 'O1', 'f32')).toBe('return (0.1 * 2.0);');
    expect(emitted(`${X}return i32(x * f);`)).toBe('return i32((16777217.0 * f));');
    expect(emitted('const x: f32 = 2.; return x > 1. ? 0.1 : 0.2;', 'O1', 'f32')).toBe(
      'return select(0.2, 0.1, (2.0 > 1.0));',
    );
  });

  it('leaves one call over f32 values, whose result is rounded once', () => {
    expect(emitted('return inverseSqrt(f32(4.)) + f;', 'O1', 'f32')).toBe(
      'return (inverseSqrt(4.0) + f);',
    );
    expect(emitted('return inverseSqrt(4.) + f;', 'O1', 'f32')).toBe('return (0.5 + f);');
  });

  it('leaves a number with no written type at its exact value', () => {
    const body = 'const x = 16777217.; return i32(x - 16777216.);';
    expect(emitted(body)).toBe('return 1;');
    expect(valuesAt(body)).toEqual([1, 1, 1]);
  });

  it('changes no GLSL, where a literal is a float already', () => {
    expect(emitGlslModule(read(`${X}return i32(x);`).module, 'fragment')).not.toContain('_c1');
  });
});

describe('a module constant that moves into a function keeps its own arithmetic (#2711)', () => {
  const moved = (value: string, use: string, result = 'f32', level: OptLevel = 'O2'): string =>
    emitModuleAt(
      bothTake(
        `"use typeshade";\nconst X: f32 = 4.;\nconst K = ${value};\nexport function t(ii: i32): ${result} { ${use} }\n`,
      ).result.module,
      level,
    );
  const SUM = 'f32(16777216) + 1 - 16777216';
  const TEXT = '(16777217.0 - 16777216.0)';

  it.each([
    [
      `i32(max(0.5 / round(X), ${SUM}))`,
      'switch (ii) { case K: return 9; default: return K; }',
      'i32',
    ],
    [`max(0.5 / round(X), ${SUM})`, 'return K;', 'f32'],
    [`[0.5 / round(X), ${SUM}]`, 'return K[1]!;', 'f32'],
    [`vec2f(0.5 / round(X), ${SUM})`, 'return K.y;', 'f32'],
  ])('%s', (value, use, result) => {
    const wgsl = moved(value, use, result);
    expect(wgsl).toContain('_k_K');
    expect(wgsl).toContain(TEXT);
    expect(wgsl).not.toContain('= 16777217.0;');
    if (result === 'i32') expect(wgsl).toContain('case 1');
  });

  it('leaves the arithmetic of the function beside it in f32', () => {
    const wgsl = moved(
      `max(0.5 / round(X), ${SUM})`,
      'const x: f32 = 16777217.; return K + f32(i32(floor(x)));',
      'f32',
      'O1',
    );
    expect(wgsl).toContain(TEXT);
    expect(wgsl).toMatch(/let (_c\d+) = 16777217\.0;[^]*floor\(\1\)/);
  });

  it.each([
    [SUM, '1.0', 'case 1:'],
    ['f32(16777216) * 1 + 3 - 16777216', '3.0', 'case 3:'],
    ['-(16777216 - f32(16777217))', '1.0', 'case 1:'],
  ])('a compute entry on WebGL2: %s', (value, text, label) => {
    const { module } = bothTake(`"use typeshade";
const X: f32 = 4.;
const K = i32(max(0.5 / round(X), ${value}));
declare const o: storage<i32[], "read_write">;
@compute([1]) export function main(): void {
  switch (o[1]!) { case K: o[0] = 9; break; default: o[0] = K; }
}
`).result;
    const glsl = JSON.stringify(buildGlCompute(module, 'main'));
    expect(glsl).toMatch(
      new RegExp(`_k_K = int\\(max\\(\\(_c\\d+ / roundEven\\(X\\)\\), ${text}\\)\\);`),
    );
    expect(glsl).toContain(label);
  });
});
