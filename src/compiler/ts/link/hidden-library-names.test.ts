// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const U = '"use typeshade";\n';

const taking = (entry: string, library?: string) =>
  bothTake(U + entry, {
    compile: library === undefined ? {} : { readDocument: () => U + library },
  }).result;

describe('a program with a declaration that hides a library type name', () => {
  it('leaves the importer its builtin array when a library keeps its own private', () => {
    const result = taking(
      "import { g } from './lib.shade';\nexport function f(a: array<f32, 4>): f32 { return a[0] + g(); }",
      'interface array { q: f32 }\nexport function g(): f32 { const s: array = { q: 1. }; return s.q; }',
    );
    expect(result.wgsl).toContain('struct lib_array {');
    expect(result.wgsl).toContain('fn f(a: array<f32, 4>) -> f32');
    expect(result.glsl).toBeDefined();
    expect(result.eval('f', [[2, 0, 0, 0]])).toBe(3);
  });

  it('takes an array imported under another name beside the builtin', () => {
    const result = taking(
      "import { array as A } from './lib.shade';\nexport function f(s: A, a: array<f32, 2>): f32 { return s.q + a[1]; }",
      'export interface array { q: f32 }',
    );
    expect(result.wgsl).toContain('fn f(s: lib_array, a: array<f32, 2>) -> f32');
    expect(result.eval('f', [{ q: 1 }, [0, 4]])).toBe(5);
  });

  it('takes a type parameter called vec3 beside an inferred vector local', () => {
    const result = taking(
      'function id<vec3>(a: vec3): vec3 { const v = vec3f(1.) * 2.; return a; }\nexport function f(x: f32): f32 { return id(x); }',
    );
    expect(result.wgsl).toContain('fn id_f32(a: f32) -> f32');
    expect(result.eval('f', [3])).toBe(3);
  });

  it('keeps a vec3_ that the file writes', () => {
    const result = taking(
      'function id<vec3>(vec3_: vec3): vec3 { return vec3_; }\nexport function f(x: f32): f32 { const vec3_ = id(x); return vec3_; }',
    );
    expect(result.wgsl).toContain('let vec3_ = id_f32(x);');
    expect(result.eval('f', [3])).toBe(3);
  });

  it('writes an enum called array under a free name', () => {
    const result = taking(
      'enum array { A, B }\nexport function f(): i32 { const e: array = array.B; return i32(e); }',
    );
    expect(result.wgsl).toContain('const a_array_B: i32 = 1;');
    expect(result.eval('f', [])).toBe(1);
  });

  it('reads an alias of an alias in parentheses', () => {
    const result = taking(
      'type A = vec3f;\ntype B = (A);\nexport function f(v: B): f32 { return v.x; }',
    );
    expect(result.wgsl).toContain('fn f(v: vec3<f32>) -> f32');
  });

  it('names the builtin apart from the file type in one sentence', () => {
    bothRefuse(
      `${U}interface array { q: f32 }\nexport function f(s: array): f32 { const l = [1., 2.]; const t: array = l; return t.q; }`,
      'TS8003',
      'Type mismatch: cannot let/const t array and array<f32, 2>. Types must match.',
    );
  });
});
