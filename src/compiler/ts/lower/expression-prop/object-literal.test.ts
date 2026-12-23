// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../../../core/backends/glsl.js';
import { wgslBackend } from '../../../../core/backends/wgsl.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { emitModuleLowered, type EmitPlugin } from '../../../../core/emit.js';
import type { ModuleDecl } from '../../../../core/ir/index.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothTake } from '../../../../testing/both-halves.js';

const HEAD = `"use typeshade";
interface R { a: f32; b: f32 }
interface Q { p: f32; r: R }
let n: f32 = 1;
function e(): f32 | undefined { n += 10; return n; }
function g(): f32 { n *= 2; return n; }
function f(q: Q, v: f32): f32 { return q.p + q.r.a * 10 + q.r.b * 100 + v; }
`;

const ORDERS: readonly (readonly [string, string, number])[] = [
  ['a moved call first', 'const r: R = { b: e() ?? 1, a: n }; return r.a * 100 + r.b;', 1111],
  ['a moved call last', 'const r: R = { a: n, b: e() ?? 1 }; return r.a * 100 + r.b;', 111],
  ['a plain call first', 'const r: R = { b: g(), a: n }; return r.a * 100 + r.b;', 202],
  [
    'two calls in reverse order',
    'const r: R = { b: e() ?? 1, a: g() }; return r.a * 1000 + r.b;',
    22011,
  ],
  [
    'a Record',
    'const r: Record<"a" | "b", f32> = { b: e() ?? 1, a: n }; return r.a * 100 + r.b;',
    1111,
  ],
  [
    'a nested literal in an argument',
    'return n + f({ r: { b: e() ?? 1, a: n }, p: n }, e() ?? 0) * 10;',
    12421,
  ],
  [
    'fields after a spread',
    'const o: R = { a: 5, b: 6 }; const r: R = { ...o, b: e() ?? 1, a: n }; return r.a * 100 + r.b;',
    1111,
  ],
  [
    'an assignment',
    'let r: R = { a: 0, b: 0 }; r = { b: n, a: g() }; return r.a * 100 + r.b;',
    201,
  ],
];

describe('the fields of an object literal run in the written order (Rule 7.9, issue 2936)', () => {
  for (const [label, body, want] of ORDERS)
    it(`${label}: the oracle, the generated CPU code, WGSL and GLSL`, () => {
      const { module } = bothTake(`${HEAD}function t(): f32 { n = 1; ${body} }
@fragment export function fs(): vec4 { return vec4(t(), 0., 0., 1.); }
`).result;
      const value = (m: ModuleDecl, make = compileModule): unknown =>
        (make(m).fns['fs']!() as number[])[0];
      expect(value(module)).toBe(want);
      expect(value(module, compileModuleJs as typeof compileModule)).toBe(want);
      for (const level of ['O0', 'O1', 'O2'] as const)
        expect(value(emitModuleLowered(module, wgslBackend, undefined, level).lowered)).toBe(want);
      let glsl: ModuleDecl | undefined;
      const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (glsl = m) };
      emitGlslModule(module, 'fragment', { plugins: [capture] });
      expect(value(glsl!)).toBe(want);
    });
});
