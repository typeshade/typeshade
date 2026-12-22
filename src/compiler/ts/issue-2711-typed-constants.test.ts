// Verifies: Rule 1.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { bothTake } from '../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const read = (body: string, result = 'i32') =>
  bothTake(`"use typeshade";\nexport function t(f: f32): ${result} {\n  ${body}\n}\n`).result;

const returned = (body: string, level: OptLevel, result?: string): string =>
  /return (.*);\n}/.exec(emitModuleAt(read(body, result).module, level))![1]!;

const valuesAt = (body: string): unknown[] => {
  const { module } = read(body);
  return LEVELS.map((level) =>
    compileModule(optimizeAt(module, level), { precision: 'f32' }).fns.t!(1),
  );
};

describe('a declared f32 keeps its type where its literal moves into a use (#2711)', () => {
  it.each([
    ['const x: f32 = 16777217.; return i32(x);', 'i32(16777216.0)', 16777216],
    [
      'const x: f32 = 16777217.; return i32(x - 16777216.);',
      'i32(f32((16777216.0 - 16777216.0)))',
      0,
    ],
    ['const x: f32 = 16777216.; return i32(x + 1.);', 'i32(f32((16777216.0 + 1.0)))', 16777216],
    ['const x: f32 = 0.13; return i32(x * 900.);', 'i32(f32((0.12999999523162842 * 900.0)))', 116],
    [
      'const x: f32 = 0.1; const y: f32 = 0.10000000001; return x == y ? 1 : 0;',
      'select(0, 1, (0.10000000149011612 == 0.10000000149011612))',
      1,
    ],
    ['const x: f32 = 16777217.; return i32(floor(x));', 'i32(f32(floor(16777216.0)))', 16777216],
    ['const x: f32 = 16777217.; return i32(-x);', 'i32(f32((-16777216.0)))', -16777216],
  ])('%s', (body, wgsl, value) => {
    expect(returned(body, 'O1')).toBe(wgsl);
    expect(valuesAt(body)).toEqual([value, value, value]);
  });

  it('writes the held value where the optimizer folds the whole tree', () => {
    expect(returned('const x: f32 = 16777217.; return i32(x);', 'O2')).toBe('i32(16777216.0)');
    expect(returned('const v = vec2(16777217., 1.); return i32(v.x);', 'O2')).toBe(
      'i32(16777216.0)',
    );
  });

  it('types a literal past the largest value that the conversion of an f32 gives', () => {
    const body = 'const x: f32 = 4294967295.; return i32(u32(x) - 4294967040);';
    expect(returned(body, 'O1')).toBe('i32((u32(f32(4294967296.0)) - 4294967040u))');
    expect(valuesAt(body)).toEqual([0, 0, 0]);
  });

  it('types the arms of a conditional whose condition is constant', () => {
    expect(returned('const x: f32 = 16777217.; return i32((x > 1. ? x : 1.) + 1.);', 'O1')).toBe(
      'i32(f32((f32(select(1.0, 16777216.0, (16777216.0 > 1.0))) + 1.0)))',
    );
  });

  it('leaves a tree whose value f64 and f32 give alike', () => {
    expect(returned('const x: f32 = 2.5; return i32(x * 2.);', 'O1')).toBe('i32((2.5 * 2.0))');
    expect(returned('const x: f32 = 0.1; return x * 2.;', 'O1', 'f32')).toBe('(0.1 * 2.0)');
    expect(returned('const x: f32 = 16777217.; return i32(x * f);', 'O1')).toBe(
      'i32((16777217.0 * f))',
    );
  });

  it('leaves a number with no written type at its exact value', () => {
    const body = 'const x = 16777217.; return i32(x - 16777216.);';
    expect(returned(body, 'O1')).toBe('1');
    expect(valuesAt(body)).toEqual([1, 1, 1]);
  });

  it('changes no GLSL, where a literal is a float already', () => {
    const { module } = read('const x: f32 = 16777217.; return i32(x);');
    expect(emitGlslModule(module, 'fragment')).toContain('return _f2i(16777217.0);');
  });
});
