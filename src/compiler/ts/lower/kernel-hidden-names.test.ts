// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';
import {
  cpuArrays,
  kernelPlan,
  program,
  typescriptArrays,
  type Arrays,
} from '../../../testing/kernel-agreement.js';

const ARGS = [[3, 1, 2], [0, 0, 0, 0], 2] as unknown as Arrays;

function gives(body: string, want: readonly number[]) {
  const source = program(body);
  const m = bothTake(source, { allowedWarnings: ['TS8070'] }).result.module;
  const out = [[3, 1, 2], want, 2] as unknown as Arrays;
  expect(typescriptArrays(source, ARGS)).toEqual(out);
  expect(cpuArrays(m, ARGS)).toEqual(out);
  const values = structuredClone(ARGS);
  compileModuleJs(m, { precision: 'f32' }).fns['f']!(...values);
  expect(values).toEqual(out);
  return m;
}

const READS = `let G: f32 = 7.;
function m(p: f32, v: f32): f32 { return p + v + G; }
`;
const WRITES = `let G: f32 = 7.;
function m(p: f32, v: f32): f32 { G += v; return p + G; }
`;

describe('a function written into a kernel function reads the module, not a parameter (#3331)', () => {
  it('beside a parameter of a local function', () => {
    const f = `export function f(a: array<f32>, out: array<f32>, s: f32): void {
  const h = (G: f32): f32 => a.reduce(m, G);
  out[0] = h(1.);
}`;
    gives(READS + f, [28, 0, 0, 0]);
    gives(WRITES + f, [35, 0, 0, 0]);
  });

  it('beside a number of the kernel function', () => {
    const f = `export function f(a: array<f32>, out: array<f32>, G: f32): void {
  const r = a.reduce(m, G);
  out[0] = r + G;
}`;
    gives(READS + f, [31, 0, 0, 0]);
    gives(WRITES + f, [38, 0, 0, 0]);
  });

  it('beside an array of the kernel function', () => {
    gives(
      `${READS}export function f(a: array<f32>, G: array<f32>, s: f32): void {
  const r = a.reduce(m, s);
  G[0] = r;
}`,
      [29, 0, 0, 0],
    );
  });

  it('through a function that captures an array', () => {
    gives(
      `${READS}export function f(a: array<f32>, out: array<f32>, s: f32): void {
  const add = (p: f32, v: f32): f32 => p + v + G + a[0];
  const h = (G: f32): f32 => a.reduce(add, G);
  const r = h(s);
  out[0] = r;
}`,
      [38, 0, 0, 0],
    );
  });

  it('through a parameter of a callback', () => {
    gives(
      `let G: f32 = 7.;
function w(v: f32): void { G += v; }
export function f(a: array<f32>, out: array<f32>, s: f32): void {
  a.forEach((G, i) => { a.forEach(w); out[i] = G; });
  out[3] = G;
}`,
      [3, 1, 2, 25],
    );
  });

  it('writes in a function whose own name is the one that is hidden', () => {
    const m = gives(
      `let G: f32 = 7.;
function add(p: f32, v: f32): f32 { const G = v * 2.; return p + G; }
export function f(a: array<f32>, out: array<f32>, G: f32): void {
  const r = a.reduce(add, G);
  out[0] = r;
}`,
      [14, 0, 0, 0],
    );
    expect(m.funcs.map((x) => x.name)).toContain('add');
    expect(JSON.stringify(m.funcs.find((x) => x.name === 'f')!.body)).not.toContain('"fn":"add"');
  });

  it('beside a constant and a function, which no parameter hides', () => {
    for (const head of [
      'const G = 7.;\nfunction w(v: f32): f32 { return G + v; }',
      'function G(v: f32): f32 { return v + 7.; }\nfunction w(v: f32): f32 { return G(v); }',
    ]) {
      const m = gives(
        `${head}\nexport function f(a: array<f32>, out: array<f32>, G: f32): void {
  a.forEach((v, i) => { out[i] = w(v) + G; });
}`,
        [12, 10, 11, 0],
      );
      expect(kernelPlan(m).plan.ranges.length).toBeGreaterThan(0);
    }
  });

  it('beside a number of the kernel function, where a default reads the variable', () => {
    gives(
      `let G: f32 = 7.;
function d(v: f32 = G): f32 { return v; }
export function f(a: array<f32>, out: array<f32>, G: f32): void {
  a.forEach((v, i) => { out[i] = d() + v + G; });
}`,
      [12, 10, 11, 0],
    );
  });

  it('beside a number of the kernel function that has the name of a binding', () => {
    const { module } = bothTake(
      program(`declare const G: uniform<f32>;
function m(p: f32, v: f32): f32 { return p + v + G; }
export function f(a: array<f32>, out: array<f32>, G: f32): void { out[0] = a.reduce(m, G); }`),
      { allowedWarnings: ['TS8070'] },
    ).result;
    for (const make of [compileModule, compileModuleJs]) {
      const made = make(module);
      made.setBinding('G', 10);
      const out = [0];
      made.fns['f']!([3, 1, 2] as never, out as never, 1 as never);
      expect(out, make.name).toEqual([37]);
    }
  });
});
