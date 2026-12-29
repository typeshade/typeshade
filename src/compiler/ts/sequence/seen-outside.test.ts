// Verifies: Rule 7.9, Rule 8.18
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import type { ConsoleEvent } from '../../../core/console.js';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';

const HELPER = 'function h(x: f32): f32 { console.log(x); return x; }';
const deep = (body: string): string => `${HELPER}
function g(x: f32): f32 { return h(x) + 1.; }
export function f(out: array<f32>, xs: array<f32>) { ${body} }`;

describe('a log of a method on an array stays behind what is written before it', () => {
  it.each<[string, string, number, number[]]>([
    ['a call that logs', 'out[0] = h(9.) + xs.reduce((a, x) => a + h(x), 0.);', 12, [9, 1, 2]],
    ['a call of a call', 'out[0] = g(9.) + xs.reduce((a, x) => a + g(x), 0.);', 15, [9, 1, 2]],
    [
      'an inner function',
      'const l = (x: f32): f32 => { console.log(x); return x; }; out[0] = l(9.) + xs.reduce((a, x) => a + l(x), 0.);',
      12,
      [9, 1, 2],
    ],
    [
      'the callback itself',
      'out[0] = h(9.) + (xs.some((x) => { console.log(x); return x > 1.; }) ? 1. : 2.);',
      10,
      [9, 1, 2],
    ],
    [
      'a call between two methods',
      'out[0] = xs.reduce((a, x) => a + h(x), 0.) + h(9.) + xs.reduce((a, x) => a + h(x * 10.), 0.);',
      42,
      [1, 2, 9, 10, 20],
    ],
    ['an argument', 'out[0] = max(h(9.), xs.reduce((a, x) => a + h(x), 0.));', 9, [9, 1, 2]],
  ])('%s', (_name, body, want, wantLogs) => {
    const { module } = bothTake(`"use typeshade";\n${deep(body)}`, {
      allowedWarnings: ['TS8070'],
    }).result;
    for (const engine of [compileModule, compileModuleJs]) {
      const logs: ConsoleEvent[] = [];
      const { fns } = engine(module, { consoleSink: (e) => logs.push(e) });
      const out = [0];
      fns.f!(out, [1, 2]);
      expect(out).toEqual([want]);
      expect(logs.flatMap((e) => [...e.args])).toEqual(wantLogs);
    }
  });
});
