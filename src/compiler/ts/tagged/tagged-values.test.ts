// Verifies: Rule 8.9 (docs/language-design.md; traced in reqs/).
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

const mutable = `class Counter {
  n: f32 = 1;
  bump(): void { this.n += 1.; }
  read(): f32 { return this.n; }
}
class Double extends Counter {
  bump(): void { this.n += 2.; }
}
`;

describe('a write through a base-typed name', () => {
  it('lands in the subclass variant and keeps the tag', () => {
    agrees(
      mutable,
      'const c: Counter = new Double(); c.bump(); c.bump(); return vec4(c.read(), c.n, c instanceof Double ? 1. : 0., 1.);',
      [5, 5, 1, 1],
    );
  });
  it('shows a write to a second name of one object', () => {
    agrees(
      mutable,
      'const a: Counter = new Double(); const b: Counter = a; b.n = 7.; return vec4(a.n, 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
  it('writes a base field through a base-typed parameter', () => {
    agrees(
      `${mutable}function setN(c: Counter): void { c.n = 9.; c.bump(); }`,
      'const c: Counter = new Double(); setN(c); return vec4(c.read(), 0., 0., 1.);',
      [11, 0, 0, 1],
    );
  });
});

describe('an accessor override', () => {
  it('runs the subclass getter', () => {
    agrees(
      `class Base { x: f32 = 1.; get value(): f32 { return this.x; } }
class Derived extends Base { get value(): f32 { return 2.; } }`,
      'const b: Base = new Derived(); return vec4(b.value, 0., 0., 1.);',
      [2, 0, 0, 1],
    );
  });
});

describe('narrowing to a class with subclasses', () => {
  it('reads a field of the middle class when the tag is a deeper class', () => {
    const head = `class Top { t: f32 = 1.; id(): f32 { return 0.; } }
class Mid extends Top { m: f32 = 2.; id(): f32 { return 1.; } }
class Low extends Mid { l: f32 = 3.; id(): f32 { return 2.; } }`;
    agrees(
      head,
      'const x: Top = new Low(); if (x instanceof Mid) { return vec4(x.m, x.id(), x.t, 1.); } return vec4(0.);',
      [2, 2, 1, 1],
    );
  });
});

describe('what stays refused', () => {
  it('refuses a base-typed value in a binding', () => {
    const base = `class Base { x: f32 = 1.; f(): f32 { return this.x; } }
class Derived extends Base { f(): f32 { return 2.; } }
`;
    const use = 'const b: Base = new Derived(); const e = b.f();';
    const message = (where: string) =>
      `"Base" is held by ${where}, and a value of a class with subclasses carries a tag and the fields of each subclass, which have no host layout. Use one concrete class, or a struct with a kind field.`;
    bothRefuse(
      `"use typeshade";\n${base}declare const g: storage<Base>;\n@fragment export function fs(): vec4 { ${use} return vec4(g.x); }`,
      'TS8002',
      message('the binding "g"'),
    );
  });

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
