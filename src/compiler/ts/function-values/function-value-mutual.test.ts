// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { functionValueT, setFunctionValueSlots } from './registry.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
type Three = (a: f32, b: f32, c: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function op2(a: f32, b: f32): f32 { return a * 10. + b; }
`;

const fragment = (body: string, before = '') =>
  `${head}${before}@fragment export function fs(): vec4 { ${body} }`;

function structCycle(emitted: string): string[] {
  const holds = new Map(
    [...emitted.matchAll(/struct (\w+) \{([^}]*)\}/g)].map((m) => [
      m[1]!,
      [...m[2]!.matchAll(/\b(_fn\w+)\b/g)].map((s) => s[1]!),
    ]),
  );
  const reaches = (from: string, seen: Set<string>): boolean =>
    (holds.get(from) ?? []).some(
      (next) => seen.has(next) || reaches(next, new Set([...seen, next])),
    );
  return [...holds.keys()].filter((name) => reaches(name, new Set([name])));
}

function agrees(body: string, value: number, before = '') {
  const { result } = bothTake(fragment(body, before));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual([value, value, value, value]);
  expect(structCycle(result.wgsl!)).toEqual([]);
  expect(structCycle(result.glsl!.fragment!)).toEqual([]);
}

describe('function values of types that hold each other (change 0162)', () => {
  it('holds a widened value and a function that captures the wider one', () => {
    agrees(
      'const f: F = sq; const g: Op = f; const h: F = (y: f32) => g(y, 1.); return vec4(h(2.));',
      4,
    );
  });
  it('holds two functions that capture each other in turn', () => {
    agrees(
      'const g: Op = op2; const h: F = (y: f32) => g(y, 1.); const k: Op = (a: f32, b: f32) => h(a) + b; return vec4(k(2., 1.));',
      22,
    );
  });
  it('holds a function returned over a parameter', () => {
    agrees(
      'const o = 1.; const f: F = sq; const g: Op = o > 100. ? op2 : f; const h = part(g, 3.); return vec4(h(2.));',
      4,
      'function part(h: Op, z: f32): F { return (a: f32) => h(a, z); }\n',
    );
  });
  it('holds a cycle of three types', () => {
    agrees(
      `const f: F = sq; const g: Op = f; const t: Three = (a: f32, b: f32, c: f32) => g(a, b) + c;
      const h: F = (y: f32) => t(y, 1., 1.); return vec4(h(2.));`,
      5,
    );
  });
  it('holds the value of the trip before in a loop', () => {
    agrees(
      `let h: Op = op2;
      for (let i = 0; i < 3; i++) {
        const h2: Op = i > 100 ? op2 : h;
        const t: F = (y: f32) => h2(y, 1.);
        h = (a: f32, b: f32) => t(a) + b;
      }
      return vec4(h(0., 0.));`,
      3,
    );
  });
});

describe('a compile after one that left a layout behind', () => {
  it('forgets the slots of the function types', () => {
    const f32 = { kind: 'scalar', scalar: 'f32' } as const;
    const one = functionValueT({ params: [f32], ret: f32 }) as { name: string };
    setFunctionValueSlots(one.name, [{ kind: 'struct', name: one.name }]);
    agrees('const f: F = sq; return vec4(f(2.));', 4);
  });
});
