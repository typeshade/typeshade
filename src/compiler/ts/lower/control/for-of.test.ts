// Verifies: Rule 8.17, Rule 12.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const program = (loop: string): string => `"use typeshade"
function ap(h: () => f32): f32 { return h(); }
function f(): f32 {
  const xs: array<f32, 2> = [10., 20.];
  let s = 0.;
  ${loop}
  return s;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(f(), 0., 0., 1.); }
`;

const ap = (h: () => number): number => h();
const xs = [10, 20];

const cases: readonly (readonly [string, string, () => number])[] = [
  [
    'an arrow that reads the element',
    'for (const x of xs) { const g = (): f32 => x; s += g(); }',
    () => {
      let s = 0;
      for (const x of xs) {
        const g = (): number => x;
        s += g();
      }
      return s;
    },
  ],
  [
    'a local function declaration that reads the element',
    'for (const x of xs) { function g(): f32 { return x; } s += g(); }',
    () => {
      let s = 0;
      for (const x of xs) {
        const g = (): number => x;
        s += g();
      }
      return s;
    },
  ],
  [
    'an arrow handed to a call',
    'for (const x of xs) { s += ap(() => x); }',
    () => {
      let s = 0;
      for (const x of xs) s += ap(() => x);
      return s;
    },
  ],
  [
    'an arrow handed to a call over a let element',
    'for (let x of xs) { x = x * 2.; s += ap(() => x); }',
    () => {
      let s = 0;
      for (let x of xs) {
        x = x * 2;
        s += ap(() => x);
      }
      return s;
    },
  ],
  [
    'an arrow that writes a let element',
    'for (let x of xs) { const g = (): void => { x = x + 1.; }; g(); s += x; }',
    () => {
      let s = 0;
      for (let x of xs) {
        const g = (): void => {
          x = x + 1;
        };
        g();
        s += x;
      }
      return s;
    },
  ],
  [
    'an arrow that writes an outer let',
    'for (const x of xs) { const g = (): void => { s += x; }; g(); }',
    () => {
      let s = 0;
      for (const x of xs) {
        const g = (): void => {
          s += x;
        };
        g();
      }
      return s;
    },
  ],
  [
    'a closure next to break',
    'for (const x of xs) { const g = (): f32 => x; if (x > 15.) { break; } s += g(); }',
    () => {
      let s = 0;
      for (const x of xs) {
        const g = (): number => x;
        if (x > 15) break;
        s += g();
      }
      return s;
    },
  ],
  [
    'a closure next to continue',
    'for (const x of xs) { const g = (): f32 => x; if (x < 15.) { continue; } s += g(); }',
    () => {
      let s = 0;
      for (const x of xs) {
        const g = (): number => x;
        if (x < 15) continue;
        s += g();
      }
      return s;
    },
  ],
  [
    'a closure over the elements of two nested loops',
    'for (const x of xs) { for (const y of xs) { const g = (): f32 => x * y; s += g(); } }',
    () => {
      let s = 0;
      for (const x of xs) {
        for (const y of xs) {
          const g = (): number => x * y;
          s += g();
        }
      }
      return s;
    },
  ],
];

describe('a closure over a for-of element runs every trip, as TypeScript runs it (Rule 8.17)', () => {
  for (const [name, loop, typescript] of cases) {
    it(name, () => {
      const halves = bothTake(program(loop));
      expect(halves.result.eval('f', [])).toBe(typescript());
    });
  }

  it('a closure over an element of a runtime-sized array keeps the loop in WGSL', () => {
    const halves = bothTake(`"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(): void {
  let s = 0.;
  for (const x of xs) { const g = (): f32 => x; s += g(); }
  xs[0] = s;
}
`);
    const wgsl = halves.result.wgsl ?? '';
    expect(wgsl).toContain('for (var _i: u32 = 0u; (_i < arrayLength(&xs)); _i = (_i + 1u)) {');
    expect(wgsl).toContain('let x = xs[_i];');
  });

  it('a closure over an element of a run-time value keeps the trips in WGSL and GLSL', () => {
    const halves = bothTake(`"use typeshade";
function f(uv: vec2): f32 {
  const xs: array<f32, 2> = [uv.x, 20.];
  let s = 0.;
  for (const x of xs) { const g = (): f32 => x; s += g(); }
  return s;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(f(uv), 0., 0., 1.); }
`);
    expect(halves.result.wgsl).toContain('let s_2 = (xs_0 + 20.0);');
    expect(JSON.stringify(halves.result.glsl)).toContain('float s_2 = (xs_0 + 20.0);');
  });
});

describe('a refused loop name says one sentence, and its closure adds none (Rule 12.4)', () => {
  it('an element that may be absent, written by a closure in the loop', () => {
    bothRefuse(
      `"use typeshade";
class P { x: f32 = 0; }
function f(): f32 {
  const a: array<P | undefined, 2> = [new P(), undefined];
  for (const p of a) { const g = (): void => { if (p !== undefined) { p.x = 1.; } }; g(); }
  return 0.;
}
@fragment export function fs(): vec4 { return vec4(f(), 0., 0., 1.); }
`,
      'TS8099',
      '"p" names an element that may be absent, and the loop writes the array or the element. ' +
        'A loop name over objects that may be absent, written in the loop, is not supported yet ' +
        '(change 0142, stage 2). Loop over the indexes.',
    );
  });
});
