import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (param: string, result: string, expr: string): string =>
  `"use typeshade";\nexport function f(a: ${param}): ${result} { return ${expr}; }\n`;

describe('a swizzle of an emulated-double vector', () => {
  it.each([
    ['vec3d', 'f64', 'a.x'],
    ['vec3d', 'vec2d', 'a.xy'],
    ['vec3d', 'vec3d', 'a.xyz'],
    ['vec2d', 'f64', 'a.y'],
    ['vec2d', 'vec2d', 'a.xy'],
    ['vec2d', 'vec2d', 'a.yx'],
  ])('%s gives %s for %s', (param, result, expr) => {
    const { result: compiled } = bothTake(program(param, result, expr));
    expect(compiled.diagnostics).toEqual([]);
  });

  it.each([
    ['vec2d', 'a.z', 'vec2f64'],
    ['vec3d', 'a.w', 'vec3f64'],
  ])('refuses a component out of range on %s: %s', (param, expr, shown) => {
    bothRefuse(program(param, 'f64', expr), 'TS8022', `${expr.slice(1)} out of range on ${shown}.`);
  });
});
