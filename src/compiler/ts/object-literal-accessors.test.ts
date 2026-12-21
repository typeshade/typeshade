// Verifies: Rule 6.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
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

describe('a literal with a method may hold a getter or a setter (proposal 0166, item 6, deviation D-11)', () => {
  it('reads a getter of a literal that also has a method', () => {
    agrees(
      '',
      'const s = { r: 2., get area(): f32 { return this.r * 3.; }, scaled(k: f32) { return this.r * k; } }; return vec4(s.area, s.scaled(5.), 0., 1.);',
      [6, 10, 0, 1],
    );
  });
  it('writes a setter of a literal that also has a method', () => {
    agrees(
      '',
      'const s = { r: 2., set size(v: f32) { this.r = v * 2.; }, get() { return this.r; } }; s.size = 4.; return vec4(s.get(), 0., 0., 1.);',
      [8, 0, 0, 1],
    );
  });
  it('holds a getter in a literal that enters the set of a contract', () => {
    agrees(
      'interface Shape { area(): f32; } function total(s: Shape): f32 { return s.area(); }',
      'const lit = { r: 2., get half(): f32 { return this.r / 2.; }, area() { return this.half * 4.; } }; return vec4(total(lit), 0., 0., 1.);',
      [4, 0, 0, 1],
    );
  });
});

describe('a method of a literal may call a function declared inside the enclosing function (deviation D-11)', () => {
  it('calls a local function that captures nothing', () => {
    agrees(
      'function make(k: f32): f32 { function triple(a: f32): f32 { return a * 3.; } const s = { r: 2., area() { return triple(this.r); } }; return s.area() + k; }',
      'return vec4(make(1.), 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
  it('calls a local arrow function that captures a local, by value', () => {
    agrees(
      'function make(k: f32): f32 { const w = k * 2.; const scale = (a: f32): f32 => a * w; const s = { r: 2., area() { return scale(this.r); } }; return s.area(); }',
      'return vec4(make(5.), make(1.), 0., 1.);',
      [20, 4, 0, 1],
    );
  });
  it('calls a local function that calls another local function', () => {
    agrees(
      'function make(k: f32): f32 { const w = k; function inner(a: f32): f32 { return a + w; } function outer(a: f32): f32 { return inner(a) * 2.; } const s = { r: 1., area() { return outer(this.r); } }; return s.area(); }',
      'return vec4(make(3.), 0., 0., 1.);',
      [8, 0, 0, 1],
    );
  });
});
