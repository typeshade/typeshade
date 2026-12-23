// Verifies: Rule 8.16 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake, bothHalves } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
class B {
  g: F = (a: f32) => a + 1.;
  set(v: F) { this.g = v; }
  set h(v: F) { this.g = v; }
  call(x: f32) { return this.g(x); }
}
`;

function agrees(body: string, expected: number[], before = '') {
  const { result } = bothTake(`${head}${before}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a function assigned to a field that an arrow function initialises (change 0162)', () => {
  it('is assigned from outside', () => {
    const result = agrees(
      'const b = new B(); const x = b.g(3.); b.g = (a: f32) => a * 2.; return vec4(x, b.g(3.), b.call(3.), 1.);',
      [4, 6, 6, 1],
    );
    expect(result.wgsl).toContain('b.g = ');
    expect(result.glsl?.fragment).toContain('switch (b.g.tag)');
  });
  it('is assigned by a method, into one object only', () => {
    agrees(
      'const b = new B(); const c = new B(); b.set(sq); return vec4(b.g(3.), c.g(3.), 0., 1.);',
      [9, 4, 0, 1],
    );
  });
  it('is assigned by a setter', () => {
    agrees('const b = new B(); b.h = tw; return vec4(b.g(3.), 0., 0., 1.);', [6, 0, 0, 1]);
  });
  it('is copied from one object to another as a value', () => {
    agrees(
      'const b = new B(); const c = new B(); b.g = sq; c.g = b.g; b.g = tw; return vec4(c.g(3.), b.g(3.), 0., 1.);',
      [9, 6, 0, 1],
    );
  });
  it('reads a variable that changes after the assignment', () => {
    agrees(
      'let k = 2.; const b = new B(); b.g = (a: f32) => a * k; k = 7.; return vec4(b.g(3.), 0., 0., 1.);',
      [21, 0, 0, 1],
    );
  });
  it('is assigned through an element and a subclass', () => {
    agrees(
      'const bs: array<B, 2> = [new B(), new B()]; let i = 1; bs[i].g = sq; return vec4(bs[0].g(3.), bs[1].g(3.), 0., 1.);',
      [4, 9, 0, 1],
    );
    agrees(
      'const d = new D(); return vec4(d.m(), d.call(5.), 0., 1.);',
      [16, 25, 0, 1],
      'class D extends B { m(): f32 { this.g = sq; return this.g(4.); } }\n',
    );
  });
  it('stays refused where the arrow function reads "this"', () => {
    const halves = bothHalves(`${head}class C { k: f32 = 5.; g: F = (a: f32) => a + this.k; }
@fragment export function fs(): vec4 { const b = new C(); b.g = sq; return vec4(b.g(3.)); }`);
    expect(halves.compiler).toEqual([
      'typeshade TS8018: Cannot assign to "b.g" — it is not a field, component or element.',
    ]);
    expect(halves.editor).toEqual(halves.compiler);
  });
});

function declaredEverywhere(emitted: string) {
  const declared = new Set([...emitted.matchAll(/^(?:fn|\w+) (\w+)\(/gm)].map((m) => m[1]!));
  const called = [...emitted.matchAll(/\b((?:fs|ap1|B_\w+)\w*)\(/g)].map((m) => m[1]!);
  return called.filter((name) => !declared.has(name));
}

describe('the functions of a field that becomes a stored field', () => {
  const before = 'function ap1(f: F, x: f32): f32 { return f(x); }\n';
  const body = (use: string) =>
    `const f: F = (y: f32) => y + 1.; const b = new B(); b.g = f; ${use}`;
  for (const [name, use] of [
    ['handed on', 'const a = ap1(b.g, 2.); return vec4(a, 0., 0., 1.);'],
    ['held again', 'const h = b.g; return vec4(h(2.), 0., 0., 1.);'],
  ] as const) {
    it(`are all declared in the emit where the field is ${name}`, () => {
      const result = agrees(body(use), [3, 0, 0, 1], before);
      expect(declaredEverywhere(result.wgsl!)).toEqual([]);
      expect(declaredEverywhere(result.glsl!.fragment!)).toEqual([]);
    });
  }
});

describe('a field of one name along a class chain becomes a stored field together', () => {
  const classes = `class S extends B { g: F = (a: f32) => a + 30.; }
class T extends B { g: F = (a: f32) => a + 40.; }\n`;
  it('is assigned on the base, and the derived class keeps its own function', () => {
    agrees(
      'const b = new B(); b.g = sq; const s = new S(); return vec4(b.call(3.), s.call(3.), 0., 1.);',
      [9, 33, 0, 1],
      classes,
    );
  });
  it('is assigned on the derived class, and the base keeps its own function', () => {
    agrees(
      'const s = new S(); s.g = sq; const b = new B(); return vec4(s.call(3.), b.call(3.), 0., 1.);',
      [9, 4, 0, 1],
      classes,
    );
  });
  it('is assigned on one sibling', () => {
    agrees(
      'const t = new T(); t.g = sq; const s = new S(); return vec4(t.call(3.), s.call(3.), 0., 1.);',
      [9, 33, 0, 1],
      classes,
    );
  });
});

describe('a field reached through an element', () => {
  it('takes a function as a field of a name does', () => {
    agrees(
      'const bs: array<B, 2> = [new B(), new B()]; let i = 0; i = i + 1; bs[i].g = sq; return vec4(bs[0].g(3.), bs[1].g(3.), 0., 1.);',
      [4, 9, 0, 1],
    );
  });
});
