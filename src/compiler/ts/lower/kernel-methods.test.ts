// Verifies: Rule 3.2, Rule 8.8
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import {
  agrees,
  cpuArrays,
  program,
  typescriptArrays,
  type Arrays,
} from '../../../testing/kernel-agreement.js';
import { copy } from '../../../core/testing/kernel-plan.js';

const DATA: Arrays = [
  [1, 2],
  [0, 0],
] as unknown as Arrays;

const OVER = 'export function f(a: array<f32>, out: array<f32>): void {';

const inLoopOnCpu = (body: string): void => {
  const source = program(body);
  const m = bothTake(source, { allowedWarnings: ['This loop runs on the CPU'] }).result.module;
  const want = typescriptArrays(source, DATA);
  expect(cpuArrays(m, DATA)).toEqual(want);
  const values = DATA.map(copy);
  compileModuleJs(m, { precision: 'f32' }).fns['f']!(...values);
  expect<Arrays>(values).toEqual(want);
};

describe('a callback that writes its own value parameter writes its own copy', () => {
  it.each([
    [
      'an accumulator named like an outer const',
      `const y = 6.;
  out[0] = a.reduce((y: f32, t: f32): f32 => { y = y + t; return y; }, 0.) + y;`,
    ],
    [
      'an accumulator with no outer binding of its name',
      `out[0] = a.reduce((y: f32, t: f32): f32 => { y = y + t; return y; }, 0.);`,
    ],
    [
      'a compound assignment',
      `const s = 100.;
  out[0] = a.reduce((s: f32, v: f32): f32 => { s += v; return s; }, 0.) + s;`,
    ],
    ['an increment', `out[0] = a.reduce((s: f32, v: f32): f32 => { s++; return s + v; }, 0.);`],
    [
      'a read after the write',
      `out[0] = a.reduce((s: f32, v: f32): f32 => { const w = v; v = v + 10.; return s + v - w; }, 0.);`,
    ],
    [
      'a name the caller declares after the call',
      `out[0] = a.reduce((s: f32, v: f32): f32 => { s += v; return s; }, 0.);
  const s = 9.;
  out[1] = s;`,
    ],
    [
      'a function expression',
      `const y = 6.;
  out[0] = a.reduce(function (y: f32, t: f32): f32 { y += t; return y; }, 0.) + y;`,
    ],
    [
      'a function declared in the body, passed by name',
      `const y = 6.;
  function red(y: f32, t: f32): f32 { y += t; return y; }
  out[0] = a.reduce(red, 0.) + y;`,
    ],
    [
      'a callback inside a callback that writes its parameter',
      `out[0] = a.reduce((s: f32, v: f32): f32 => { s += a.reduce((s: f32, v: f32): f32 => { s += v; return s; }, 0.); return s + v; }, 0.);`,
    ],
    [
      'an inner callback that reads the written parameter of the outer one',
      `out[0] = a.reduce((s: f32, v: f32): f32 => { s += 1.; return a.reduce((u: f32, w: f32): f32 => u + w + s, v); }, 0.);`,
    ],
  ])('%s', (_, body) => inLoopOnCpu(`${OVER}\n  ${body}\n}`));

  it('a named arrow of the file, passed by name', () => {
    inLoopOnCpu(
      `const red = (s: f32, v: f32): f32 => { let t = s; s += v; return s + t; };\n` +
        `${OVER}\n  out[0] = a.reduce(red, 0.);\n}`,
    );
  });

  it.each([
    [
      'forEach',
      `let n = 0.;
  const x = 7.;
  a.forEach((x: f32) => { x += 1.; n += x; });
  out[0] = n + x;`,
    ],
    [
      'a second parameter of reduce',
      `const v = 50.;
  out[0] = a.reduce((s: f32, v: f32): f32 => { v *= 2.; return s + v; }, 0.) + v;`,
    ],
    [
      'some',
      `const x = 7.;
  out[0] = (a.some((x: f32): bool => { x += 1.; return x > 3.5; }) ? 1. : 0.) + x;`,
    ],
    [
      'every',
      `const x = 7.;
  out[0] = (a.every((x: f32): bool => { x -= 1.; return x >= 0.5; }) ? 1. : 0.) + x;`,
    ],
    [
      'findIndex',
      `const x = 7.;
  out[0] = f32(a.findIndex((x: f32): bool => { x += 1.; return x > 2.5; })) + x;`,
    ],
    [
      'findLastIndex',
      `const x = 7.;
  out[0] = f32(a.findLastIndex((x: f32): bool => { x += 1.; return x > 2.5; })) + x;`,
    ],
  ])('%s, on every tier', (_, body) => {
    agrees(`${OVER}\n  ${body}\n}`, DATA);
  });

  it('a parameter named like a module variable that a nested callback reads', () => {
    inLoopOnCpu(
      `let t: f32 = 13.;\n` +
        `${OVER}\n  const g = (u: f32): void => { out[0] += t + u; };\n` +
        `  a.forEach((t: f32): void => { out.forEach(g); out[1] += t; });\n}`,
    );
  });

  it('a callback that writes a field of its object parameter', () => {
    inLoopOnCpu(
      `class P { x: f32 = 0.; }\n` +
        `function red(p: P, v: f32): P { p.x = p.x * 10. + v; return p; }\n` +
        `${OVER}\n  const p = new P();\n  p.x = 5.;\n  out[0] = a.reduce(red, new P()).x + p.x;\n}`,
    );
  });
});
