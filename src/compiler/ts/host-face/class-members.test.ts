// Verifies: Rule 8.29 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { hostFace } from '../host-face.js';

const source = `"use typeshade";
type F = (a: f32) => f32;
function g1(a: f32): f32 { return a + 1.; }
export class A {
  static m(a: f32): f32 { return a + 1.; }
}
export class B extends A {
  static m: F = g1;
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(B.m(1.) + A.m(1.), 0., 0., 1.);
}
`;

describe('a static field of a subclass over a static method of the base', () => {
  it('is not callable from host code as the base method', () => {
    bothTake(source);
    const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: '/app/runtime.ts' });
    expect(face.diagnostics).toEqual([]);
    expect(face.view).toContain(
      '/** Not callable from host code: "B.m" is a static field, and a host reads no static ' +
        'field of a class. */\n  static m: never;',
    );
  });
});
