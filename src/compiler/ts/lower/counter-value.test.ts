// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { fp64Lower } from '../../../core/passes/fp64-lower.js';
import { startDebugSession } from '../../../debug/session.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileTsSource } from '../source-file.js';

const once = (value: number, place: string): string => {
  const [header, trips] =
    value < 0 ? [`let i = ${value + 1}; i < m; i--`, 2] : [`let i = ${value}; i > n; i--`, 1];
  return `"use typeshade";
function widen(x: f64): f64 { return x; }
export function t(n: u32, m: i32): f64 {
  let d = f64(0.5);
  let trips: u32 = 0;
  for (${header}) { ${place} trips += 1; if (trips == ${trips}) { break; } }
  return d;
}`;
};

const moduleOf = (source: string) => {
  const compiled = compileTsSource(source, { fileName: 'a.shade.ts' });
  return {
    consts: [...compiled.consts],
    structs: compiled.structs.map((s) => s.decl),
    bindings: [...compiled.bindings],
    funcs: [...compiled.funcs],
  };
};

const VALUES = [-1, -65537, 16777217, -2147483648, 2147483647, 4294967295];

describe('a loop counter read as an f64 (Rule 7.5, change 0207)', () => {
  it.each(VALUES)('holds %d exactly in the oracle, the generated code and the debugger', (v) => {
    for (const place of ['d = i;', 'd = f64(i);', 'd = widen(i);', 'const q: f64 = i; d = q;']) {
      const source = once(v, place);
      bothTake(source);
      const module = moduleOf(source);
      expect(compileModule(module).fns['t']!(7, 7)).toBe(v);
      expect(compileModule(module, { precision: 'f32' }).fns['t']!(7, 7)).toBe(v);
      expect(compileModuleJs(module, { gpuStubs: true }).fns['t']!(7, 7)).toBe(v);
      expect(startDebugSession(module, 't', [7, 7], { stopOnEntry: false }).result).toBe(v);
    }
  });

  it.each(VALUES)('holds %d exactly in the two words of both flavors', (v) => {
    for (const flavor of ['float', 'integer'] as const) {
      const lowered = fp64Lower(moduleOf(once(v, 'd = i;')), { flavor });
      const [hi, lo] = compileModule(lowered, { precision: 'f32' }).fns['t']!(7, 7) as number[];
      expect([hi, hi! + lo!], flavor).toEqual([Math.fround(v), v]);
    }
  });

  it('converts the integer exactly, and keeps one cast where the header proves a small counter', () => {
    const wgslOf = (header: string): string =>
      bothTake(`"use typeshade";
export function t(n: i32, m: u32): f32 {
  let d = f64(0.5);
  for (${header}) { d += i; }
  return f32(d);
}`).result.wgsl!;
    expect(wgslOf('let i = 0; i < n; i++')).toContain('df64_fromI32(i,');
    expect(wgslOf('let i = 0; i < m; i++')).toContain('df64_fromU32(i,');
    expect(wgslOf('let i = 0; i <= 16777216; i++')).toContain('df64_fromI32(i,');
    expect(wgslOf('let i = -16777217; i < 0; i++')).toContain('df64_fromI32(i,');
    expect(wgslOf('let i = -4; i < 16777216; i++')).toContain('vec2<f32>(f32(i), 0.0)');
  });

  it.each(['i += 16777216;', '[i, k] = [i + 16777216, k + 1];'])(
    'converts all the bits of the counter of a small header whose body writes it by %s',
    (write) => {
      const source = `"use typeshade";
export function t(): f32 {
  let d = f64(0.5);
  let k = 0;
  for (let i = 0; i < 16; i++) { if (k < 1) { k = 0; ${write} } d += i; }
  return f32(d);
}`;
      expect(bothTake(source).result.wgsl!).toContain('df64_fromI32(i,');
    },
  );

  it('needs f64() around an integer that is no such counter', () => {
    const program = (header: string, value: string): string => `"use typeshade";
export function t(n: i32): f64 {
  let s = f64(0.);
  for (${header}) { const k = i32(f32(s)); s += ${value}; }
  return s;
}`;
    const sums = [
      ['let i = 0; i < n; i++', 'k', 0],
      ['let i: i32 = 16777217; i > n; i--', 'i', 16777217 + 16777216],
      ['let i = 0; i < n; i++', 'i % 2', 2],
    ] as const;
    for (const [header, value, sum] of sums) {
      const { result } = bothTake(program(header, `f64(${value})`));
      expect(result.eval('t', [header.includes('>') ? 16777215 : 5])).toBe(sum);
      bothRefuse(
        program(header, value),
        'TS8003',
        'Type mismatch: cannot += f64 and i32 — no implicit int/float conversion. ' +
          'Cast explicitly: f64(intVal) or i32(floatVal) / u32(floatVal).',
      );
    }
  });
});
