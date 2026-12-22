// Verifies: Rule 12.6 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../../core/backends/wgsl.js';
import { bothTake } from '../../../../testing/both-halves.js';

const program = (fields: string): string => `'use typeshade';
abstract class Shape {
  r: f32 = 1;
  abstract area(): f32;
}
class Disc extends Shape {
  area(): f32 {
    return 3 * this.r * this.r;
  }
}
class Square extends Shape {
${fields}
  side: f32 = 2;
  area(): f32 {
    return this.side * this.side;
  }
}
@fragment
export function fs(): vec4 {
  const s: Shape = new Disc();
  return vec4(s.area(), 0, 0, 1);
}
`;

const wgsl = (fields: string): string =>
  emitModuleAt(bothTake(program(fields)).result.module, 'O0');

describe('the zero of a field of a class in a tagged class', () => {
  it('is a bool vector of false', () => {
    const w = wgsl('  m: vec3b = vec3b(true, false, true);');
    expect(w).toContain('vec3<bool>(false, false, false)');
    expect(w).not.toContain('vec3<bool>(0u');
  });

  it('is a float vector of zero', () => {
    expect(wgsl('  m: vec3 = vec3(1, 2, 3);')).toContain('vec3<f32>(0.0, 0.0, 0.0)');
  });

  it('is an integer vector of zero', () => {
    expect(wgsl('  m: vec3i = vec3i(1, 2, 3);')).toContain('vec3<i32>(0, 0, 0)');
  });
});
