import { describe, it, expect } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { compileModule } from './oracle.js';
import { compileModuleJs, generateModuleJs } from './cpu-codegen.js';
import type { ConsoleEvent } from './console.js';
import type { CpuValue } from './cpu-runtime.js';

const source = `"use typeshade";
export function f4(v: vec4): vec4 { return v.wzyx; }
export function f3(v: vec3): vec3 { return v.xzy; }
export function f3to2(v: vec3): vec2 { return v.zx; }
export function f2(v: vec2): vec2 { return v.yx; }
export function f2to4(v: vec2): vec4 { return v.xyyx; }
export function i3(v: vec3i): vec3i { return v.zxy; }
export function u3(v: vec3u): vec3u { return v.yzx; }
export function b3(v: vec3): vec3 { const m = v > vec3(1.5); return select(vec3(0.), vec3(1.), m.zyx); }
export function sum(v: vec4): vec4 { return v.wzyx + v.xxyy * 0.5; }
function make(x: f32): vec3 {
  console.log(x);
  return vec3(x, x + 1., x + 2.);
}
export function once(x: f32): vec3 { return make(x).zyx; }
export function onceScalar(x: f32): f32 { return make(x).yx.y; }
export function onceSum(x: f32): vec3 { return make(x).zyx + make(x + 10.).xzy; }
`;

const PRECISIONS = ['f64', 'f32'] as const;

const cases: [string, CpuValue[], CpuValue][] = [
  ['f4', [[1, 2, 3, 4]], [4, 3, 2, 1]],
  ['f3', [[1, 2, 3]], [1, 3, 2]],
  ['f3to2', [[1, 2, 3]], [3, 1]],
  ['f2', [[1, 2]], [2, 1]],
  ['f2to4', [[1, 2]], [1, 2, 2, 1]],
  ['i3', [[-1, 2, 3]], [3, -1, 2]],
  ['u3', [[1, 2, 3]], [2, 3, 1]],
  ['b3', [[1, 2, 3]], [1, 1, 0]],
  ['sum', [[1, 2, 3, 4]], [4.5, 3.5, 3, 2]],
  ['once', [5], [7, 6, 5]],
  ['onceScalar', [5], 5],
  ['onceSum', [5], [7 + 15, 6 + 17, 5 + 16]],
];

describe('a swizzle with constant indices', () => {
  const { result } = bothTake(source);

  for (const precision of PRECISIONS) {
    for (const [name, args, want] of cases) {
      it(`gives the same value on both engines: ${name} at ${precision}`, () => {
        for (const make of [compileModule, compileModuleJs]) {
          const cm = make(result.module, { precision });
          expect(cm.fns[name]!(...(JSON.parse(JSON.stringify(args)) as never[]))).toEqual(want);
        }
      });
    }
  }

  it('evaluates its base once, in order', () => {
    for (const make of [compileModule, compileModuleJs]) {
      const events: ConsoleEvent[] = [];
      const cm = make(result.module, { consoleSink: (e) => events.push(e) });
      cm.fns.once!(5);
      expect(events).toHaveLength(1);
      events.length = 0;
      cm.fns.onceScalar!(5);
      expect(events).toHaveLength(1);
      events.length = 0;
      cm.fns.onceSum!(5);
      expect(events).toHaveLength(2);
    }
  });

  it('reads the components of the base without the swizzle helper', () => {
    const gen = generateModuleJs(result.module, { precision: 'f32' });
    expect(gen.fallbacks).toEqual([]);
    for (const body of gen.fns) expect(body).not.toContain('.swiz');
  });
});
