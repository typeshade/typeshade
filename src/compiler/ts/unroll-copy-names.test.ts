import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { fixpoint } from '../../core/passes/opt/optimize.js';

const program = (names: readonly [string, string]): string => `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}
@vertex
export function vs(vi: builtin<"vertex_index">): VsOut {
  const p: vec2 = vec2(f32(vi), 0);
  return { pos: vec4(p, 0, 1), uv: p };
}
function sum(a: f32, b: f32, c: f32): f32 {
  let r: f32 = 0;
  for (let j = 0; j < 2; j++) {
    let ${names[0]}: f32 = a * f32(j + 1);
    if (c > 0) {
      let ${names[1]}: f32 = b * 10;
      r += ${names[0]} + ${names[1]};
    }
  }
  return r;
}
export function shade(a: f32, b: f32, c: f32): f32 {
  return sum(a, b, c);
}
@fragment
export function fs(v: VsOut): vec4 {
  return vec4(sum(v.uv.x, v.uv.y, 1), 0, 0, 1);
}`;

const expected = (a: number, b: number, c: number): number => {
  let r = 0;
  for (let j = 0; j < 2; j++) if (c > 0) r += a * (j + 1) + b * 10;
  return r;
};

const declared = (text: string, re: RegExp): string[] => [...text.matchAll(re)].map((m) => m[1]!);
const distinct = (names: readonly string[]): boolean => new Set(names).size === names.length;

describe.each([
  ['t', '_t'],
  ['_t', '__t'],
  ['__t', 't'],
  ['t', '_u0_t'],
] as const)('unrolled copies of the locals `%s` and `%s`', (first, second) => {
  const { result } = bothTake(program([first, second]));
  const module = result.module;

  it('keeps the value of the CPU oracle', () => {
    const run = compileModule(fixpoint(module)).fns.shade!;
    const cases: [number, number, number][] = [
      [0.5, 2, 1],
      [3, -1, 1],
      [3, -1, -1],
    ];
    for (const [a, b, c] of cases)
      expect(run(a, b, c), `args=${a},${b},${c}`).toBeCloseTo(expected(a, b, c), 4);
  });

  it('declares no name twice in WGSL', () => {
    const names = declared(result.wgsl!, /\b(?:let|var) (\w+)/g);
    expect(distinct(names.filter((n) => n.includes('_u')))).toBe(true);
  });

  it('declares no name twice and none with a double underscore in GLSL', () => {
    const glsl = result.glsl!.fragment;
    const names = declared(glsl, /\b(?:float|int|uint) (\w+) =/g);
    expect(distinct(names.filter((n) => n.includes('_u')))).toBe(true);
    for (const n of names) expect(n).not.toContain('__');
  });
});

const SHELL = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}
@vertex
export function vs(vi: builtin<"vertex_index">): VsOut {
  const p: vec2 = vec2(f32(vi), 0);
  return { pos: vec4(p, 0, 1), uv: p };
}
@fragment
export function fs(v: VsOut): vec4 {
  return vec4(shade(v.uv.x, v.uv.y), 0, 0, 1);
}`;

describe('unrolled loops that nest or follow each other', () => {
  const nested = bothTake(`${SHELL}
export function shade(a: f32, b: f32): f32 {
  let r: f32 = 0;
  for (let i = 0; i < 2; i++) {
    let t: f32 = a * f32(i + 1);
    for (let j = 0; j < 2; j++) {
      let _t: f32 = b * f32(j + 1);
      r += t * 10 + _t;
    }
  }
  return r;
}`);
  const twoLoops = bothTake(`${SHELL}
export function shade(a: f32, b: f32): f32 {
  let r: f32 = 0;
  for (let i = 0; i < 2; i++) {
    let t: f32 = a * f32(i + 1);
    r += t;
  }
  for (let j = 0; j < 2; j++) {
    let _t: f32 = b * f32(j + 1);
    r += _t * 100;
  }
  return r;
}`);

  it('keeps the value of a nested loop whose locals strip to one name', () => {
    const run = compileModule(fixpoint(nested.result.module)).fns.shade!;
    let want = 0;
    for (let i = 1; i <= 2; i++) for (let j = 1; j <= 2; j++) want += 3 * i * 10 + 5 * j;
    expect(run(3, 5)).toBeCloseTo(want, 4);
  });

  it('keeps the value of two loops unrolled in one function', () => {
    const run = compileModule(fixpoint(twoLoops.result.module)).fns.shade!;
    expect(run(3, 5)).toBeCloseTo(3 + 6 + 500 + 1000, 4);
  });
});

const wgslLocals = (wgsl: string): string[] => declared(wgsl, /\b(?:let|var) (\w+)/g);
const glslLocals = (glsl: string): string[] =>
  declared(glsl, /(?<!const )\b(?:float|int|uint) (\w+) =/g);

describe.each([['_u0_t'], ['_u0_t_1']] as const)(
  'a parameter named `%s` and the copies of the locals `t` and `_t`',
  (param) => {
    const { result } = bothTake(`${SHELL}
export function shade(a: f32, b: f32): f32 {
  return helper(a, b, 1);
}
function helper(a: f32, ${param}: f32, c: f32): f32 {
  let r: f32 = 0;
  if (c > 0) {
    for (let j = 0; j < 2; j++) {
      let t: f32 = a * f32(j + 1);
      let _t: f32 = t + 1;
      r += _t + ${param};
    }
  }
  return r;
}`);

    it('keeps the value of the CPU oracle', () => {
      const run = compileModule(fixpoint(result.module)).fns.shade!;
      expect(run(3, 5)).toBeCloseTo(4 + 5 + 7 + 5, 4);
    });

    it('declares no local that takes the name of the parameter, in WGSL and GLSL', () => {
      expect(wgslLocals(result.wgsl!)).not.toContain(param);
      expect(glslLocals(result.glsl!.fragment)).not.toContain(param);
    });
  },
);

describe('a module const named like the copy of a local', () => {
  const { result } = bothTake(`${SHELL}
const _u0_t: f32 = 100;
export function shade(a: f32, b: f32): f32 {
  let r: f32 = 0;
  for (let j = 0; j < 2; j++) {
    let t: f32 = a * f32(j + 1) + b;
    r += t + _u0_t;
  }
  return r;
}`);

  it('keeps the value of the CPU oracle', () => {
    const run = compileModule(fixpoint(result.module)).fns.shade!;
    expect(run(3, 5)).toBeCloseTo(8 + 100 + 11 + 100, 4);
  });

  it('declares no local that takes the name of the const, in WGSL and GLSL', () => {
    expect(wgslLocals(result.wgsl!)).not.toContain('_u0_t');
    expect(glslLocals(result.glsl!.fragment)).not.toContain('_u0_t');
  });
});

describe('a local named with a trailing underscore', () => {
  const { result } = bothTake(program(['t_', '_t_']));

  it('declares no name that holds a double underscore in WGSL', () => {
    for (const n of wgslLocals(result.wgsl!)) expect(n).not.toContain('__');
  });
});
