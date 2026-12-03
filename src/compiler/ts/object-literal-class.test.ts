// Verifies: Rule 6.9 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';

const program = (head: string, body: string) => `"use typeshade";
${head}
@fragment export function fs(): vec4 { ${body} }
`;

function agrees(head: string, body: string, expected: number[]) {
  const { result } = bothTake(program(head, body));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('an object literal with a method is one anonymous class (proposal 0166, items 4 to 6)', () => {
  it('calls a method of an unannotated literal directly', () => {
    agrees(
      '',
      'const x = 3.; const s = { area() { return x; } }; return vec4(s.area(), 0., 0., 1.);',
      [3, 0, 0, 1],
    );
  });
  it('reads and writes the fields of the literal through this', () => {
    agrees(
      '',
      'const s = { n: 1., bump(d: f32) { this.n += d; return this.n; } }; const a = s.bump(2.); const b = s.bump(3.); return vec4(a, b, s.n, 1.);',
      [3, 6, 6, 1],
    );
  });
  it('gives each literal site its own class', () => {
    agrees(
      '',
      'const a = { v: 1., get() { return this.v; } }; const b = { w: vec2(2., 3.), get() { return this.w.y; } }; return vec4(a.get(), b.get(), 0., 1.);',
      [1, 3, 0, 1],
    );
  });
  it('captures a parameter of the enclosing function by value', () => {
    agrees(
      'function make(k: f32): f32 { const s = { r: 2., scaled() { return this.r * k; } }; return s.scaled(); }',
      'return vec4(make(5.), make(7.), 0., 1.);',
      [10, 14, 0, 1],
    );
  });
  it('captures a struct local', () => {
    agrees(
      'class P { x: f32 = 4; y: f32 = 5; }',
      'const p = new P(); const s = { sum() { return p.x + p.y; } }; return vec4(s.sum(), 0., 0., 1.);',
      [9, 0, 0, 1],
    );
  });
  it('enters the set of a contract where one is expected', () => {
    agrees(
      'interface Shape { area(): f32; } function total(s: Shape): f32 { return s.area(); }',
      'const x = 3.; return vec4(total({ area() { return x; } }), 0., 0., 1.);',
      [3, 0, 0, 1],
    );
  });
  it('holds a literal in a local typed by the contract', () => {
    agrees(
      'interface Shape { area(): f32; }',
      'const x = 3.; const s: Shape = { area() { return x * 2.; } }; return vec4(s.area(), 0., 0., 1.);',
      [6, 0, 0, 1],
    );
  });
  it('holds a literal and a class in one contract chosen by ?:', () => {
    agrees(
      'interface Shape { area(): f32; } class Disc implements Shape { r: f32 = 2.; area(): f32 { return 3. * this.r; } } function pick(k: f32): Shape { const m = k * 10.; return k > 0. ? new Disc() : { area() { return m; } }; }',
      'return vec4(pick(1.).area(), pick(-1.).area(), 0., 1.);',
      [6, -10, 0, 1],
    );
  });
  it('holds two literals in a sized array of the contract', () => {
    agrees(
      'interface Shape { area(): f32; }',
      'const a: array<Shape, 2> = [{ area() { return 1.; } }, { area() { return 4.; } }]; return vec4(a[0].area(), a[1].area(), 0., 1.);',
      [1, 4, 0, 1],
    );
  });
  it('emits the same struct on every target', () => {
    const { result } = bothTake(
      program(
        'interface Shape { area(): f32; } function total(s: Shape): f32 { return s.area(); }',
        'const x = fract(0.5); return vec4(total({ area() { return x; } }), 0., 0., 1.);',
      ),
    );
    expect(result.wgsl).toContain('struct ObjectLiteral_');
    expect(result.glsl?.fragment).toContain('ObjectLiteral_');
  });
  it('refuses a variable that changes after the literal captured it', () => {
    bothRefuse(
      program(
        '',
        'let x = 1.; const s = { area() { return x; } }; x = 2.; return vec4(s.area(), 0., 0., 1.);',
      ),
      'TS8099',
      '"x" is read by a method of an object literal, and it is written after the literal exists. A method keeps the value "x" had when the literal was built, and a variable that changes later is not supported yet (change 0166, deviation D-1).',
    );
  });
  it('refuses a getter in a literal with a method', () => {
    bothRefuse(
      program(
        '',
        'const s = { get a() { return 1.; }, m() { return 2.; } }; return vec4(s.m(), 0., 0., 1.);',
      ),
      'TS8099',
      'A getter or a setter in an object literal with a method is not supported yet (change 0166, deviation D-3). Write it as a method.',
    );
  });
});
