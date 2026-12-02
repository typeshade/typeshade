import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const shapes = `abstract class Shape {
  r: f32 = 1;
  abstract area(): f32;
}
class Disc extends Shape {
  area(): f32 { return 3. * this.r * this.r; }
}
class Square extends Shape {
  side: f32 = 2;
  area(): f32 { return this.side * this.side; }
}
`;
const program = (head: string, body: string) => `"use typeshade";
${shapes}${head}
@fragment export function fs(): vec4 { ${body} }
`;

function agrees(head: string, body: string, expected: number[]) {
  const { result } = bothTake(program(head, body));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

describe('a base-typed value that holds a subclass (Rule 8.9)', () => {
  it('dispatches a call on a local by the tag', () => {
    agrees(
      '',
      'const s: Shape = new Disc(); const q: Shape = new Square(); return vec4(s.area(), q.area(), 0., 1.);',
      [3, 4, 0, 1],
    );
  });
  it('takes a base-typed parameter', () => {
    agrees(
      'function h(s: Shape): f32 { return s.area(); }',
      'return vec4(h(new Disc()), h(new Square()), 0., 1.);',
      [3, 4, 0, 1],
    );
  });
  it('holds two classes in one sized array', () => {
    agrees(
      '',
      'const a: array<Shape, 2> = [new Disc(), new Square()]; return vec4(a[0].area(), a[1].area(), 0., 1.);',
      [3, 4, 0, 1],
    );
  });
  it('holds a subclass in a field', () => {
    agrees(
      'class Holder { s: Shape; constructor(s: Shape) { this.s = s; } }',
      'const h = new Holder(new Square()); return vec4(h.s.area(), 0., 0., 1.);',
      [4, 0, 0, 1],
    );
  });
  it('reads the tag with instanceof and narrows in the then branch', () => {
    agrees(
      '',
      'const s: Shape = new Square(); if (s instanceof Square) { return vec4(s.side, 1., 0., 1.); } return vec4(0.);',
      [2, 1, 0, 1],
    );
  });
  it('answers instanceof for each class', () => {
    agrees(
      '',
      'const s: Shape = new Square(); return vec4(s instanceof Square ? 1. : 0., s instanceof Disc ? 1. : 0., s instanceof Shape ? 1. : 0., 1.);',
      [1, 0, 1, 1],
    );
  });
});

describe('a tag chosen at run time', () => {
  it('emits a switch on the tag in WGSL and GLSL', () => {
    const head = `function pick(k: f32): f32 {
  let s: Shape = new Disc();
  if (k > 0.) { s = new Square(); }
  return s.area();
}`;
    const { result } = bothTake(program(head, 'return vec4(pick(1.), pick(-1.), 0., 1.);'));
    expect(result.wgsl).toContain('switch');
    expect(result.glsl?.fragment).toContain('switch');
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([4, 3, 0, 1]);
  });
});

describe('what stays refused', () => {
  it('refuses an unproved downcast until the run-time error flag exists', () => {
    bothRefuse(
      program(
        '',
        'const s: Shape = new Square(); const q = s as Square; return vec4(q.side, 0., 0., 1.);',
      ),
      'TS8099',
      '"s as Square" reads the tag of a Shape that no "instanceof" test proved; a failed cast needs the run-time error flag, which is not supported yet. Test the value with "instanceof Square" first.',
    );
  });
});
