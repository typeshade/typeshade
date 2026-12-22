import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../testing/both-halves.js';

const program = (params: readonly string[], body: string): string =>
  `"use typeshade"\nexport function g(${params.map((t, i) => `p${i}: ${t}`).join(', ')}) { return ${body}; }\n`;

describe('mix of a vector of doubles takes its second argument as a vector, as mix of f32 vectors does (Rule 5.3, Rule 12.7)', () => {
  it('refuses an f32 scalar as the second argument, in both halves', () => {
    bothRefuse(
      program(['vec2f64', 'f32', 'f32'], 'mix(p0, p1, p2)'),
      'TS8036',
      "mix takes arguments of one type; the first is vec2f64, this one f32. Splat the scalar to the vector's size as doubles: vec2f64(f64(x)).",
    );
  });

  it('refuses an f64 scalar as the second argument, in both halves', () => {
    bothRefuse(
      program(['vec3f64', 'f64', 'f32'], 'mix(p0, p1, p2)'),
      'TS8036',
      "mix takes arguments of one type; the first is vec3f64, this one f64. Splat the scalar to the vector's size: vec3f64(x).",
    );
  });

  it('refuses the same shape over f32 vectors with the same words', () => {
    bothRefuse(
      program(['vec2', 'f32', 'f32'], 'mix(p0, p1, p2)'),
      'TS8036',
      "mix takes arguments of one type; the first is vec2, this one f32. Splat the scalar to the vector's size: vec2(x).",
    );
  });

  it('takes the neighbours', () => {
    bothTake(program(['vec2f64', 'vec2f64', 'f32'], 'mix(p0, p1, p2)'));
    bothTake(program(['vec2f64', 'f64', 'f32'], 'mix(p0, vec2f64(p1), p2)'));
    bothTake(program(['vec2f64', 'f32', 'f32'], 'mix(p0, vec2f64(f64(p1)), p2)'));
    bothTake(program(['f64', 'f32', 'f32'], 'mix(p0, p1, p2)'));
  });
});
