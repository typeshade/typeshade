// Verifies: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { compileModule } from '../../../core/oracle.js';
import { emitModule } from '../../../core/backends/wgsl.js';

const entry = (body: string) =>
  `@fragment export function fs(): vec4 { ${body} return vec4(a, 0., 0., 1.); }`;
const holding = `"use typeshade";
type F = (y: f32) => f32;
function mk(z: f32): F { return (y: f32) => y + z; }
${entry('const g = mk(2.); const a = g(2.);')}`;

describe('a compiled module that holds function values', () => {
  it.each([
    ['holds none', `"use typeshade";\n${entry('const a = 1.;')}`],
    [
      'holds others of the same type',
      holding
        .replace('z: f32', 'z: vec3')
        .replace('+ z', '+ z.y')
        .replace('mk(2.)', 'mk(vec3(1.))'),
    ],
  ])('keeps its struct after a compile of a program that %s', (_, next) => {
    const { result } = bothTake(holding);
    const text = emitModule(result.module);
    expect(compile(next).diagnostics).toEqual([]);
    expect(emitModule(result.module)).toBe(text);
    expect(compileModule(result.module).fns.fs!()).toEqual([4, 0, 0, 1]);
  });
});
