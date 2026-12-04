import { describe, expect, it } from 'vitest';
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
