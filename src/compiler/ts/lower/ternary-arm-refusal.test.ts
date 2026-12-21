import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const HANDLE = (type: string): string =>
  `A ternary cannot take ${type} arms: a resource handle is not a value, and no variable can hold one. Read each resource where it is used, and select between the results.`;
const RUNTIME_ARRAY = (type: string): string =>
  `A ternary cannot take ${type} arms: a runtime-sized array has no size to copy, and no variable can hold one. Select between the elements you read.`;
const HOLDS_RUNTIME_ARRAY = (type: string): string =>
  `A ternary cannot take ${type} arms: ${type} holds a runtime-sized array, which has no size to copy, and no variable can hold it. Select between the values you read from it.`;

const USE = '"use typeshade";\n';

describe('a ternary over a value that no variable can hold (Rule 12.6, OD-13)', () => {
  it('refuses two textures, as the argument of a call', () => {
    bothRefuse(
      `${USE}declare const a: texture_2d<f32>;\ndeclare const b: texture_2d<f32>;\nexport function f(c: bool): vec4 { return textureLoad(c ? a : b, vec2<i32>(0, 0), 0); }\n`,
      'TS8003',
      HANDLE('texture_2d<f32>'),
    );
  });

  it('refuses two textures, held in a local', () => {
    bothRefuse(
      `${USE}declare const a: texture_2d<f32>;\ndeclare const b: texture_2d<f32>;\nexport function f(c: bool): vec4 { const t = c ? a : b; return textureLoad(t, vec2<i32>(0, 0), 0); }\n`,
      'TS8003',
      HANDLE('texture_2d<f32>'),
    );
  });

  it('refuses two depth textures', () => {
    bothRefuse(
      `${USE}declare const a: texture_depth_2d;\ndeclare const b: texture_depth_2d;\nexport function f(c: bool): f32 { return textureLoad(c ? a : b, vec2<i32>(0, 0), 0); }\n`,
      'TS8003',
      HANDLE('texture_depth_2d'),
    );
  });

  it('refuses two samplers', () => {
    bothRefuse(
      `${USE}declare const t: texture_2d<f32>;\ndeclare const a: sampler;\ndeclare const b: sampler;\nexport function f(c: bool): vec4 { return textureSampleLevel(t, c ? a : b, vec2(0.), 0.); }\n`,
      'TS8003',
      HANDLE('sampler'),
    );
  });

  it('refuses two runtime-sized arrays', () => {
    bothRefuse(
      `${USE}declare const a: storage<array<f32>, "read">;\ndeclare const b: storage<array<f32>, "read">;\nexport function f(c: bool): f32 { return (c ? a : b)[0]; }\n`,
      'TS8003',
      RUNTIME_ARRAY('array<f32>'),
    );
  });

  it('refuses a struct that holds a runtime-sized array', () => {
    bothRefuse(
      `${USE}interface P { xs: array<f32>; k: f32 }\nexport function f(c: bool, a: P, b: P): f32 { return (c ? a : b).k; }\n`,
      'TS8003',
      HOLDS_RUNTIME_ARRAY('P'),
    );
  });

  it.each([
    ['a vector', 'vec3', 'a', 'a'],
    ['a matrix', 'mat3x3', 'a', 'a'],
    ['a fixed array', 'array<f32, 4>', 'a', 'a[1]'],
    ['a struct', 'S', 'a', 'a.k'],
  ])('takes %s', (_name, type, _arm, use) => {
    const result = type === 'vec3' ? 'vec3' : type === 'mat3x3' ? 'mat3x3' : 'f32';
    bothTake(
      `${USE}interface S { k: f32 }\nexport function f(c: bool, a: ${type}, b: ${type}): ${result} { return (c ? a : b)${use === 'a' ? '' : use.slice(1)}; }\n`,
    );
  });
});
