// Verifies: Rule 6.3, Rule 7.4, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { ${body} }\n`;

describe('a module const that is one part of an earlier constant (issue #3337, Rule 6.3)', () => {
  it.each([
    ['a component', 'const v = vec2(1., 2.);\nconst a = v.y;', 'const a: f32 = 2.0;', 2],
    ['a component of an operation', 'const v = vec2(1., 2.) * 3.;\nconst a = v.y;', undefined, 6],
    ['a component of a splat', 'const v = vec3(4.);\nconst a = v.z;', 'const a: f32 = 4.0;', 4],
    [
      'a component of a nested vector',
      'const w = vec2(1., 2.);\nconst v = vec3(5., w);\nconst a = v.z;',
      'const a: f32 = 2.0;',
      2,
    ],
    ['a swizzle', 'const v = vec3(1., 2., 3.);\nconst s = v.zx;\nconst a = s.x;', undefined, 3],
    ['an element', 'const xs = [3., 2.];\nconst a = xs[1];', 'const a: f32 = 2.0;', 2],
    [
      'an element at a constant index',
      'const i = 1;\nconst xs = [3., 2.];\nconst a = xs[i];',
      'const a: f32 = 2.0;',
      2,
    ],
    [
      'a field',
      'interface U { a: f32; b: vec2 }\nconst u: U = { a: 3., b: vec2(1., 7.) };\nconst a = u.b.y;',
      'const a: f32 = 7.0;',
      7,
    ],
    [
      'a column',
      'const m = mat2x2(vec2(1., 2.), vec2(3., 4.));\nconst c = m[1];\nconst a = c.x;',
      undefined,
      3,
    ],
  ])('takes %s', (_, top, emitted, value) => {
    const { result } = bothTake(file(top, 'return a;'));
    expect(result.eval('f', [2])).toBe(value);
    if (emitted !== undefined) expect(result.wgsl).toContain(emitted);
  });

  it('takes a double at double precision', () => {
    const top = 'const v = vec2f64(1., 2.) * 0.1;\nconst d = v.y;';
    expect(bothTake(file(top, 'return f32(d * 5.);')).result.eval('f', [2])).toBe(1);
  });

  it('keeps the read where a builtin makes the vector', () => {
    const { result } = bothTake(
      file('const v = normalize(vec2(3., 4.));\nconst a = v.x;', 'return a;'),
    );
    expect(result.wgsl).toContain('const a: f32 = v.x;');
    expect(result.eval('f', [2])).toBeCloseTo(0.6, 6);
  });

  it.each([
    ['const v = vec2(1., 2.);\nconst K: i32 = v.x;', 'i32', 'f32'],
    ['const K: i32 = vec2(1., 2.).x;', 'i32', 'f32'],
    ['const xs = [1., 2.];\nconst K: u32 = xs[0];', 'u32', 'f32'],
    ['const v = vec2i(1, 2);\nconst K: f32 = v.x;', 'f32', 'i32'],
  ])('refuses the part under another written type: %s', (top, declared, held) => {
    const [sentence] = bothHalves(file(top, 'return x;')).compiler;
    expect(sentence).toBe(
      `typeshade TS8003: Module const "K" is declared ${declared} but its value is ${held}.`,
    );
  });

  it('refuses an index that is out of range', () => {
    bothRefuse(
      file('const xs = [3., 2.];\nconst a = xs[2];', 'return a;'),
      'TS8016',
      'Index 2 is out of range for length 2.',
    );
  });

  it('refuses a part inside a larger expression, as before', () => {
    bothRefuse(
      file('const v = vec2(1., 2.);\nconst a = v.x + 1.;', 'return a;'),
      'TS8003',
      'Module const "a" must be constant: a literal, a whole earlier module const, a ' +
        'constructor over those, or arithmetic over those. It may call a math builtin over ' +
        'those, but not a declared function or a derivative, and it cannot read a resource, or ' +
        'take a component, field or element inside a larger expression.',
    );
  });

  it.each([
    ['const v = vec4(1., 2., 3., 4.);', 'v'],
    ['const v = vec4(1., vec2(2., 3.), 4.) * 1.;', 'v'],
    ['const v = vec4f64(1., 2., 3., 4.);', 'v'],
    ['const xs = [vec4(1., 2., 3., 4.), vec4(0.)];', 'xs[0]'],
    ['const m = mat2x4(vec4(0.), vec4(1., 2., 3., 4.));', 'm[1]'],
    ['class S { v: vec4 }\nconst s: S = { v: vec4(1., 2., 3., 4.) };', 's.v'],
    ['namespace N { export const v = vec4(1., 2., 3., 4.); }', 'N.v'],
    ['class C { static v = vec4(1., 2., 3., 4.); }', 'C.v'],
  ])('reads r, g, b and a as x, y, z and w: %s', (top, value) => {
    const sum = 'return f32(a) * 1000. + f32(b) * 100. + f32(c.x) * 10. + f32(c.y);';
    const read = (names: string): string => {
      const [first, last, pair] = names.split(' ');
      const decls = `const a = ${value}.${first};\nconst b = ${value}.${last};`;
      return file(`${top}\n${decls}\nconst c = ${value}.${pair};`, sum);
    };
    expect(bothTake(read('y w zx')).result.eval('f', [2])).toBe(2431);
    expect(bothTake(read('g a br')).result.eval('f', [2])).toBe(2431);
  });

  it.each([
    ['vec2(1., 2.)', 'b', '.b out of range on vec2.'],
    ['vec3f64(1., 2., 3.)', 'a', '.a out of range on vec3f64.'],
    ['vec4(1.)', 'xg', '.xg mixes xyzw and rgba sets (WGSL forbids, e.g. ".xg").'],
    ['vec4(1.)', 'q', ".q — 'q' is not a component (xyzw / rgba)."],
  ])('refuses a component that %s has not: %s', (value, name, sentence) => {
    const top = `const v = ${value};\nconst a = v.${name};`;
    expect(bothHalves(file(top, 'return x;')).compiler).toEqual([`typeshade TS8022: ${sentence}`]);
  });
});
