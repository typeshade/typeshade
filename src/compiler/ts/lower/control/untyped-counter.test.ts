// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { compileModule } from '../../../../core/oracle.js';
import { startDebugSession } from '../../../../debug/session.js';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { hostFace } from '../../host-face.js';
import { compileTsSource } from '../../source-file.js';

const nested = (inner: string, outer = 'let i = 0; i < 40; i++'): string =>
  `"use typeshade";
declare const a: storage<array<f32>>;
export function t(p: f32, n: i32): f32 {
  let s = 0.; const k = i32(p);
  for (${outer}) { const from = i * 4; for (${inner}) { s += j * 0.5; } }
  return s;
}`;

const REFUSED = (type: string): string =>
  `Type mismatch: cannot * ${type} and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`;

describe('the header names whose type no word of the author states (Rule 7.5, change 0207)', () => {
  it.each([
    ['a number', 'let j = 0; j < 90; j++'],
    ['another such counter', 'let j = i; j < 90; j++'],
    ['arithmetic over one', 'let j = i + 1; j < 90; j++'],
    ['a builtin over one', 'let j = max(i - 1, 0); j < 90; j++'],
    ['a constant over one', 'let j = from; j < from + 4; j++'],
    ['a length', 'let j = a.length - 1; j > 0; j--'],
  ])('takes a start that is %s', (_label, inner) => {
    expect(bothTake(nested(inner)).result.wgsl).toContain('(f32(j) * 0.5)');
  });

  it.each([
    ['an annotation', 'let j: i32 = 0; j < 90; j++', 'i32'],
    ['a cast', 'let j = u32(0); j < 90; j++', 'u32'],
    ['a typed parameter', 'let j = n; j < 90; j++', 'i32'],
    ['a typed operand', 'let j = i + n; j < 90; j++', 'i32'],
    ['a constant that a cast makes', 'let j = k; j < 90; j++', 'i32'],
  ])('leaves out a start that is %s', (_label, inner, type) => {
    bothRefuse(nested(inner), 'TS8003', REFUSED(type));
  });

  it('leaves out a start at the result of a builtin that has one type', () => {
    const source = `"use typeshade";
declare const tex: texture_2d<f32>;
export function t(): f32 {
  let s = 0.;
  for (let j = textureDimensions(tex).x; j > 0; j--) { s += j * 0.5; }
  return s;
}`;
    bothRefuse(source, 'TS8003', REFUSED('u32'));
  });

  it('leaves out a start at an annotated counter', () => {
    const source = nested('let j = i; j < 90; j++', 'let i: i32 = 0; i < 40; i++');
    bothRefuse(source, 'TS8003', REFUSED('i32'));
  });
});

const kernel = (counter: string): string => `"use typeshade";
export function ramp(xs: array<f32>, out: array<f32>) {
  for (let i = 0; i < xs.length; i++) { out[i] = xs[i] * ${counter} + (${counter} - 2) * 0.5; }
}`;

describe('a counter read as a float on each path', () => {
  it('keeps the GPU plan of a kernel loop, with no TS8070', () => {
    const { result, editor } = bothHalves(kernel('i'));
    expect(result.diagnostics).toEqual([]);
    expect(editor).toEqual([]);
    const options = { fileName: '/app/m.shade.ts', runtime: '/app/runtime.ts' };
    const { code } = hostFace(kernel('i'), options);
    expect(code).toContain('ramp_loop0');
    expect(code).toBe(hostFace(kernel('f32(i)'), options).code!);
  });

  it('gives one value in the oracle, the generated code and the debugger', () => {
    const source = `"use typeshade";
export function t(n: u32, x: f32): f32 {
  let s = 0.;
  for (let i = 0; i < n; i++) { s += (i - 2) * 0.5 + max(i, x) - -i / 4.; }
  return s;
}`;
    bothTake(source);
    const compiled = compileTsSource(source, { fileName: 'a.shade.ts' });
    const module = {
      consts: [...compiled.consts],
      structs: compiled.structs.map((s) => s.decl),
      bindings: [...compiled.bindings],
      funcs: [...compiled.funcs],
    };
    let plain = 0;
    for (let i = 0; i < 6; i++) plain += (i - 2) * 0.5 + Math.max(i, 1.5) - -i / 4;
    expect(compileModule(module).fns['t']!(6, 1.5)).toBe(plain);
    expect(compileModuleJs(module, { gpuStubs: true }).fns['t']!(6, 1.5)).toBe(plain);
    expect(startDebugSession(module, 't', [6, 1.5], { stopOnEntry: false }).result).toBe(plain);
  });
});
