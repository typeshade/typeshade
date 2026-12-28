// Verifies: Rule 9.2, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';

const PARAMETERS =
  'a: f64, b: f64, x: f32, i: i32, c: bool, v: vec3f64, w: vec3f64, u: vec2f64, m: mat2<f64>';

const program = (body: string): string =>
  `"use typeshade";\nexport function f(${PARAMETERS}): void {\n  ${body}\n}\n`;

const TYPES: Readonly<Record<string, string>> = {
  'min(x, a)': 'f64',
  'min(a, x)': 'f64',
  'clamp(x, 0, a)': 'f64',
  'mix(a, b, x)': 'f64',
  'step(x, a)': 'f64',
  'sin(a)': 'f64',
  'atan(a, b)': 'f64',
  'mod(a, b)': 'f64',
  'ldexp(a, i)': 'f64',
  'select(a, 0.1, c)': 'f64',
  'length(a)': 'f64',
  'length(v)': 'f64',
  'distance(a, b)': 'f64',
  'dot(v, w)': 'f64',
  'dpdx(a)': 'f64',
  'Math.sin(a)': 'f64',
  'Math.sin(x)': 'f32',
  'Math.max(x, a)': 'f64',
  'm[1][0]': 'f64',
  'v[i]': 'f64',
  'determinant(m)': 'f64',
  'f64()': 'f64',
  'f64(c)': 'f64',
  'i32(a)': 'i32',
  'sin(v)': 'vec3f64',
  'dpdx(v)': 'vec3f64',
  'mix(v, w, a)': 'vec3f64',
  'mix(v, w, x)': 'vec3f64',
  'min(v, x)': 'vec3f64',
  'mod(v, a)': 'vec3f64',
  'cross(v, w)': 'vec3f64',
  'refract(v, w, x)': 'vec3f64',
  'normalize(v)': 'vec3f64',
  'vec3f64(a) % a': 'vec3f64',
  'v % w': 'vec3f64',
  'v ** w': 'vec3f64',
  'vec3f64(u, 1)': 'vec3f64',
  'vec3<f64>(0.1, a, 1)': 'vec3f64',
  'vec3f64(vec3(x))': 'vec3f64',
  'vec3(v)': 'vec3',
  'vec3i(v)': 'vec3i',
  'v.xy': 'vec2f64',
  'm * u': 'vec2f64',
  'u * m': 'vec2f64',
  'm[1]': 'vec2f64',
  'm[i]': 'vec2f64',
  'mat2<f64>()[1]': 'vec2f64',
  'mat2<f64>(u, u)': 'mat2x2<f64>',
  'm * a': 'mat2x2<f64>',
  'm + m': 'mat2x2<f64>',
  'transpose(m)': 'mat2x2<f64>',
};

describe('the type of an operation on the f64 family, as the editor hovers it', () => {
  it.each(Object.entries(TYPES))('%s is %s', (expression, type) => {
    const { hover } = bothTake(program(`const r = ${expression};`));
    expect(hover('r =')).toBe(`\`\`\`ts\nconst r: ${type}\n\`\`\``);
  });
});

describe('a matrix of f32 built from a matrix of doubles', () => {
  const sizes = [2, 3, 4];
  const shapes = sizes.flatMap((c) => sizes.map((r) => [c, r] as const));
  const forms = shapes.flatMap(([c, r]) =>
    sizes
      .filter((n) => n >= Math.max(c, r))
      .flatMap((n) => ['', 'f'].map((f) => [`mat${c}x${r}${f}(mat${n}<f64>())`, `mat${c}x${r}`])),
  );
  it.each(forms)('%s is a %s', (expression, type) => {
    const { hover } = bothTake(program(`const r = ${expression};`));
    expect(hover('r =')).toBe(`\`\`\`ts\nconst r: ${type}\n\`\`\``);
  });
});

describe('the forms that stay refused', () => {
  it.each([
    [
      'a vector of doubles as a vector of f32',
      'const r: vec3 = v;',
      'TS8003: Type mismatch: cannot let/const r vec3 and vec3f64. A vector of doubles is not ' +
        'narrowed to a vector of f32; convert the value with vec3(x).',
    ],
    [
      'a matrix of doubles as a matrix of f32',
      'const r: mat2 = m;',
      'TS8003: Type mismatch: cannot let/const r mat2x2 and mat2x2<f64>. A matrix of doubles is not ' +
        'narrowed to a matrix of f32; convert the value with mat2x2(x).',
    ],
    [
      'a non-square matrix of doubles',
      'let r: mat2x3<f64>;',
      'TS8027: mat2x3<f64> is not supported yet: a matrix of doubles is square (mat2<f64>, ' +
        'mat3<f64> or mat4<f64>). Declare it mat2x3 and narrow, or use a square shape.',
    ],
    [
      'a vector of another size',
      'const r = vec3f64(vec2(x));',
      'TS8019: Vector constructor component count mismatch.',
    ],
  ])('%s', (_, body, sentence) => {
    const { compiler, editor } = bothHalves(program(body));
    expect(compiler).toEqual([`typeshade ${sentence}`]);
    expect(editor.filter((line) => line.startsWith('typeshade'))).toEqual([
      `typeshade ${sentence}`,
    ]);
  });
});
