// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { bothRefuse } from '../../testing/both-halves.js';
import { LEVELS, expectValue, formEntry, takeForm, wgslAt } from '../../testing/direct-form.js';

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const ZERO = (divisor: string) =>
  `${TS_CODES.TYPE_MISMATCH} Division by zero: "${divisor}" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.`;

const fs = (body: string, consts = '') => `"use typeshade"
${consts}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let x: f32 = uv.x
  ${body}
  return vec4(x, 0., 0., 1.)
}
`;

describe('a division by a constant zero, written in a function (change 0168, P2a, P2c, P2d)', () => {
  it('takes an integer division and remainder, with the value of a run-time zero divisor', () => {
    const cases: [string, string, number, number][] = [
      ['f32(i32(uv.x) / 0)', 'f32(i32(uv.x))', 7, 7],
      ['f32(i32(uv.x) % 0)', 'f32(0)', 7, 0],
      ['f32(u32(uv.x) / 0)', 'f32(u32(uv.x))', 7, 7],
      ['f32(u32(uv.x) % 0)', 'f32(0u)', 7, 0],
    ];
    for (const [expr, wgsl, x, want] of cases) {
      const halves = takeForm(expr);
      for (const level of LEVELS) expect(wgslAt(halves, level), expr).toContain(wgsl);
      expect(expectValue(halves, x), expr).toBe(want);
    }
  });

  it('takes a float division and remainder by 0., and binds the numerator', () => {
    const bound = takeForm('1. / 0.');
    const modulo = takeForm('1. % 0.');
    for (const level of LEVELS) {
      expect(wgslAt(bound, level)).toMatch(/let _c\d+ = 1\.0;[^]*\(_c\d+ \/ 0\.0\)/);
      expect(wgslAt(modulo, level)).toMatch(/let _c\d+ = 1\.0;[^]*\(_c\d+ % 0\.0\)/);
    }
    expect(expectValue(bound, 1)).toBe(Infinity);
    expect(expectValue(modulo, 1)).toBeNaN();
  });

  it('takes a run-time numerator over 0., which stays as written', () => {
    const halves = takeForm('uv.x / 0.');
    for (const level of LEVELS) expect(wgslAt(halves, level)).toContain('(uv.x / 0.0)');
    expect(expectValue(halves, 1)).toBe(Infinity);
  });

  it('takes the same forms through a variable and a statement', () => {
    for (const [expr, before] of [
      ['f32(s)', '  let s = i32(uv.x) / 0\n'],
      ['f32(s)', '  let s: i32 = i32(uv.x) % 0\n'],
      ['y', '  let y: f32 = uv.x / 0.\n'],
    ] as const) {
      takeForm(expr, before);
    }
  });

  it('keeps the refusal at module scope, for a constant and for a variable', () => {
    for (const [form, type, divisor] of [
      ['7 / 0', 'i32', '0'],
      ['7 % 0', 'i32', '0'],
      ['1. / 0.', 'f32', '0.'],
      ['1. % 0.', 'f32', '0.'],
    ] as const) {
      for (const [declare, read] of [
        ['const K', 'K'],
        ['let V', 'V'],
      ] as const) {
        bothRefuse(
          formEntry(`f32(${read})`, '', `${declare}: ${type} = ${form};`),
          TS_CODES.TYPE_MISMATCH,
          ZERO(divisor).slice(TS_CODES.TYPE_MISMATCH.length + 1),
        );
      }
    }
  });
});

describe('division by a constant zero (#68)', () => {
  it('1: a negated vector const with a zero component, in a module const', () => {
    const errors = errorsOf(`"use typeshade";
const A: vec3 = vec3(1., 2., 3.);
const Z: vec3 = vec3(1., 0., 1.);
const Y: vec3 = A / -Z;
@fragment export function fs(): vec4 { return vec4(Y, 1.); }
`);
    expect(errors[0]).toBe(ZERO('-Z'));
  });

  it('2: vector arithmetic over consts, in a module const', () => {
    const errors = errorsOf(`"use typeshade";
const SIZE: vec3 = vec3(4., 0., 4.);
const STEP: vec3 = SIZE * 0.5;
const Q: vec3 = vec3(1., 2., 3.) / STEP;
@fragment export function fs(): vec4 { return vec4(Q, 1.); }
`);
    expect(errors[0]).toBe(ZERO('STEP'));
  });

  it('3: in a function body, a float division by a constant zero compiles (P2c)', () => {
    const cases: [string, string, string, string][] = [
      ['1. / K', '', 'const K: f32 = 0.', '(_c1 / K)'],
      ['(vec3(1., 2., 3.) / Z).y', '', 'const Z: vec3 = vec3(1., 0., 1.)', '(_c1 / Z).y'],
      ['1. / k', '  const k = 0.\n', '', '(_c1 / 0.0)'],
    ];
    for (const [expr, before, module, wgsl] of cases) {
      const halves = takeForm(expr, before, module);
      expect(wgslAt(halves, 'O2'), expr).toContain(wgsl);
    }
    expect(expectValue(takeForm('1. / K', '', 'const K: f32 = 0.'), 1)).toBe(Infinity);
    expect(
      expectValue(takeForm('(vec3(1., 2., 3.) / Z).y', '', 'const Z: vec3 = vec3(1., 0., 1.)'), 1),
    ).toBe(Infinity);
  });

  it('3: a compound assignment in a body', () => {
    expect(errorsOf(fs('x /= 0.'))).toEqual([ZERO('0.')]);
    expect(errorsOf(fs('x %= 0.'))).toEqual([ZERO('0.')]);
    expect(errorsOf(fs('x /= K * 2.', 'const K: f32 = 0.'))).toEqual([ZERO('K * 2.')]);
  });

  it('3: a compound assignment keeps its refusal, in both halves', () => {
    for (const body of ['x /= 0.', 'x %= 0.']) {
      bothRefuse(
        fs(body),
        TS_CODES.TYPE_MISMATCH,
        ZERO('0.').slice(TS_CODES.TYPE_MISMATCH.length + 1),
      );
    }
  });

  it('a vector const with no zero component divides as it always did', () => {
    const r = compile(`"use typeshade";
const Z: vec3 = vec3(1., 2., 4.);
@fragment export function fs(): vec4 { return vec4(vec3(1., 2., 3.) / Z, 1.); }
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.eval('fs', [])).toEqual([1, 1, 0.75, 1]);
  });

  it('a divisor it cannot fold passes', () => {
    expect(errorsOf(fs('x = 1. / uv.y'))).toEqual([]);
    expect(errorsOf(fs('x /= uv.y * 0.'))).toEqual([]);
    expect(errorsOf(fs('x = 1. / K', 'const K: f32 = 2.'))).toEqual([]);
  });

  it('4: a parameter may shadow a module const without folding to that constant', () => {
    const src = `"use typeshade";
const K: f32 = 2.;
function g(K: f32): f32 { return K + 1.; }
@fragment export function fs(): vec4 { return vec4(g(1.), 0., 0., 1.); }
`;
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.module.funcs.find((fn) => fn.name === 'g')!.params[0]!.name).toBe('K');
    expect(r.eval('fs')).toEqual([2, 0, 0, 1]);
  });
});
