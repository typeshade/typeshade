// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileModule } from '../../core/oracle.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const editor = (source: string): string[] => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', source);
  return service.getDiagnostics('a.shade.ts').map((d) => `${String(d.code)}: ${d.message}`);
};

const fn = (body: string): string => `"use typeshade";
function h(a: u32): u32 { return a; }
function hi(a: i32): i32 { return a; }
export function t(vi: u32, ii: i32, x: f32): f32 {
  let a = 0.;
  ${body}
  return a;
}`;
const ARGS = [3, 5, 2] as const;

describe('a conversion that starts a counter declares its type', () => {
  it('u32(3) counts in u32, as u32(x) does', () => {
    for (const [start, value] of [
      ['u32(3)', 3 + 4 + 5 + 6 + 7],
      ['u32(x)', 2 + 3 + 4 + 5 + 6 + 7],
    ] as const) {
      const source = fn(`for (let j = ${start}; j < 8; j++) { a += f32(h(j)); }`);
      const result = compile(source);
      expect(result.diagnostics).toEqual([]);
      expect(editor(source)).toEqual([]);
      expect(result.wgsl).toMatch(/var j(_\d+)?: u32|h\(\d+u\)/);
      expect(result.eval('t', ARGS)).toBe(value);
    }
    const signed = fn('for (let j = i32(3); j < 8; j++) { a += f32(hi(j)); }');
    expect(compile(signed).diagnostics).toEqual([]);
    expect(editor(signed)).toEqual([]);
    expect(compile(signed).eval('t', ARGS)).toBe(25);
  });

  it('an f32(3) start counts in f32, so an i32 use of the counter is refused (#1242)', () => {
    const source = fn('for (let j = f32(3); j < 8; j++) { a += f32(hi(j)); }');
    const lines = compile(source).diagnostics.map((d) => `${d.code}: ${d.message}`);
    expect(lines).toEqual(['TS8003: Argument 1 of "hi" type mismatch.']);
    expect(editor(source)).toEqual(lines);
    const converted = fn('for (let j = f32(3); j < 8; j++) { a += f32(hi(i32(j))); }');
    expect(compile(converted).diagnostics).toEqual([]);
    expect(editor(converted)).toEqual([]);
    expect(compile(converted).eval('t', ARGS)).toBe(25);
  });

  it('unsigned arithmetic below zero wraps in a u32 counter', () => {
    const source = fn('for (let j = u32(2); j < 6; j++) { a += f32(j - 3); }');
    const result = compile(source);
    expect(result.diagnostics).toEqual([]);
    expect(editor(source)).toEqual([]);
    const cpu = compileModule(result.module, { precision: 'f32' });
    expect((cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...ARGS)).toBe(4294967296);
    const flipped = fn('for (let j = u32(3); j < 8; j++) { a += f32(~j); }');
    const flippedResult = compile(flipped);
    expect(flippedResult.diagnostics).toEqual([]);
    expect(editor(flipped)).toEqual([]);
    const flippedCpu = compileModule(flippedResult.module, { precision: 'f32' });
    expect((flippedCpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...ARGS)).toBe(
      21474836480,
    );
  });

  it('a u32 counter used as an i32 is refused, as u32(x) is', () => {
    for (const [body, sentence] of [
      ['for (let j = u32(3); j < 8; j++) { a += f32(-j); }', 'Unary "-" is not defined on u32'],
      ['for (let j = u32(3); j < 8; j++) { let q: i32 = j; a += f32(q); }', 'Type mismatch'],
      ['for (let j = u32(3); j < 8; j++) { a += f32(j & ii); }', 'cannot bitwise u32 and i32'],
      ['for (let j = u32(0); j < 2; j++) { a += f32(ii + j); }', 'cannot + i32 and u32'],
      [
        'for (let j = u32(0); j < ii; j++) { a += 1.; }',
        'Type mismatch: cannot compare u32 and i32',
      ],
      [
        'for (let j = u32(0); j < 8; j++) { a += f32(hi(j)); }',
        'Argument 1 of "hi" type mismatch.',
      ],
    ] as const) {
      const source = fn(body);
      const lines = compile(source).diagnostics.map((d) => `${d.code}: ${d.message}`);
      expect(lines).toEqual([expect.stringContaining(sentence)]);
      expect(editor(source)).toEqual(lines);
    }
  });

  it('a u32 counter that counts down to zero leaves its type (TS8006)', () => {
    const source = fn('for (let j = u32(3); j >= 0; j--) { a += 1.; if (a > 9.) { break; } }');
    const lines = compile(source).diagnostics.map((d) => `${d.code}: ${d.message}`);
    expect(lines).toEqual([expect.stringMatching(/^TS8006: /)]);
    expect(editor(source)).toEqual(lines);
  });
});
