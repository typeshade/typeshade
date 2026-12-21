import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { hostFace } from './host-face.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;

const countOf = (text: string, part: string): number => text.split(part).length - 1;

describe('a kernel loop keeps its counter proof after a component write', () => {
  const kernel = (statement: string): string =>
    program(`export function k(out: array<vec2>, xs: array<f32>): void {
  for (let i: u32 = 0; i < 8; i++) {
    ${statement}
  }
}`);
  const checksOf = (source: string) => {
    const face = hostFace(source, { fileName: '/app/m.shade.ts' });
    const entry = face.exports?.find((e) => e.kind === 'kernel');
    return entry?.kind === 'kernel' ? entry.face.gpu?.loops.map((l) => l.checks) : undefined;
  };
  for (const statement of [
    'out[i].xy = vec2(xs[i], 1.);',
    'out[i].xy *= vec2(2., 3.);',
    'out[i].x = 1.;',
  ]) {
    it(statement, () => {
      const source = kernel(statement);
      bothTake(source);
      expect(checksOf(source)?.[0]).toContainEqual({ param: 'out', a: 1, c: 0 });
    });
  }
  it('an index with an offset keeps its counter proof', () => {
    const source = kernel('out[i + 1].xy = vec2(1., 1.);');
    bothTake(source);
    expect(checksOf(source)?.[0]).toContainEqual({ param: 'out', a: 1, c: 1 });
  });
});

describe('a continue inside a for', () => {
  const source = program(`export function f(): i32 {
  let s: i32 = 0;
  for (let i: i32 = 0; i < 4; i++) {
    if (i == 1) {
      continue;
    }
    s += i;
  }
  return s;
}`);
  it('keeps the update in the loop header, so each continue runs it', () => {
    const { result } = bothTake(source);
    expect(result.wgsl).toContain('for (var i: i32 = 0; (i < 4); i = (i + 1)) {');
    expect(result.wgsl).toContain('if ((i == 1)) {\n      continue;\n    }');
  });
  it('skips only the continued iteration on the CPU oracle', () => {
    const { result } = bothTake(source);
    expect(compileModule(result.module).fns['f']!()).toBe(0 + 2 + 3);
  });
});

describe('a compound update of a member in a for header', () => {
  const source = program(`export class P { a: f32 = 0.; }
export function f(ps: array<P, 4>): void {
  for (let i: i32 = 0; i < 4; ps[i].a += 1.) {
    i++;
  }
}`);
  it('is written once', () => {
    const { result } = bothTake(source);
    expect(countOf(result.wgsl ?? '', '.a += 1.0')).toBe(1);
    expect(countOf(result.glsl?.fragment ?? '', '.a += 1.0')).toBe(1);
  });
});

describe('a constant for step on an i32 counter', () => {
  const source = program(`export function f(): i32 {
  let s: i32 = 0;
  for (let i: i32 = 1; i < 40; i *= (1 + 1)) {
    s += i;
  }
  for (let j: i32 = 1001; j > 0; j += -2) {
    s += 1;
  }
  return s;
}`);
  it('emits i32 steps', () => {
    const { result } = bothTake(source);
    expect(result.wgsl).toContain('for (var i: i32 = 1; (i < 40); i *= 2) {');
    expect(result.wgsl).toContain('for (var j: i32 = 1001; (j > 0); j += -2) {');
  });
  it('runs the steps on the CPU oracle', () => {
    const { result } = bothTake(source);
    expect(compileModule(result.module).fns['f']!()).toBe(1 + 2 + 4 + 8 + 16 + 32 + 501);
  });
});

describe('an f64 for step', () => {
  const source = program(`export function f(): f64 {
  let s: f64 = f64(0.);
  for (let x: f64 = f64(0.); x < f64(4.); x += f64(1.)) {
    s += x;
  }
  return s;
}`);
  it('compiles and the step is a double-float add, not an f32 literal step', () => {
    const { result } = bothTake(source);
    expect(result.wgsl).toMatch(/x = df64_add\(x, _licm\d, _fp64_g\)\) \{/);
    expect(result.wgsl).not.toMatch(/x \+= 1\.0/);
  });
  it('computes the sum in double on the CPU oracle', () => {
    const { result } = bothTake(source);
    expect(compileModule(result.module).fns['f']!()).toBe(6);
  });
});
