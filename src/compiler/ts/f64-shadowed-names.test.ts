import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { compileModule } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';

const PROGRAMS: readonly (readonly [string, string, number])[] = [
  [
    'a parameter shadows a module variable of f64',
    'let v: f64 = 1.;\nexport function h(v: f32): f32 { return v + 1.; }\n',
    2,
  ],
  [
    'a parameter shadows a module constant of f64',
    'const v: f64 = 1.;\nexport function h(v: f32): f32 { return v + 1.; }\n',
    2,
  ],
  [
    'a local shadows a module variable of f64',
    'let v: f64 = 1.;\nexport function h(x: f32): f32 { const v = x * 2.; return v + 1.; }\n',
    3,
  ],
  [
    'another function reads and writes the variable',
    'let v: f64 = 1.;\nfunction g(): f32 { v = v + 1.; return f32(v); }\n' +
      'export function h(v: f32): f32 { return v + 1. + g() * 0.; }\n',
    2,
  ],
];

describe('a name that hides an f64 of the module (issue #2844)', () => {
  it.each(PROGRAMS)('%s', (_name, program, want) => {
    const { module } = bothTake(`"use typeshade";\n${program}`).result;
    for (const precision of ['f32', 'f64'] as const) {
      expect(compileModule(module, { precision }).fns.h!(1)).toBe(want);
    }
    expect(emitModule(module)).toContain('fn h(');
    expect(String(emitGlslModule(module))).toContain('float h(');
  });
});
