// Verifies: Rule 12.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { bothRefuse } from '../../testing/both-halves.js';
import {
  LEVELS,
  expectValue,
  formEntry,
  takeForm,
  valueAt,
  wgslAt,
} from '../../testing/direct-form.js';

const errorsOf = (src: string): string[] =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const editorOf = (src: string): string[] => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', src);
  return service.getDiagnostics('a.ts').map((d) => `${String(d.code)} ${d.message}`);
};

const fs = (body: string, consts = ''): string => `"use typeshade"
${consts}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x
  let v: vec2 = uv
  ${body}
  return vec4(y, v.x, 0., 1.)
}
`;

const AT = 1.5;

describe('an f32 operation past the range, written in a function (change 0168, P3)', () => {
  it('takes literal and const operands, binds them, and evaluates at run time', () => {
    const cases: [string, string, string, number][] = [
      ['uv.x + 1e30 * 1e30', '', '', 1e60 + AT],
      ['uv.x + -1e30 * 1e30', '', '', -1e60 + AT],
      ['uv.x + 1e30 / 1e-30', '', '', 1e60 + AT],
      ['uv.x + K * K', '', 'const K: f32 = 1e30', 1e60 + AT],
      ['uv.x + (K + K)', '', 'const K: f32 = 2e38', 4e38 + AT],
      ['uv.x + k * k', '  const k = 1e30\n', '', 1e60 + AT],
    ];
    for (const [expr, before, module, want] of cases) {
      const halves = takeForm(expr, before, module);
      for (const level of LEVELS) expect(wgslAt(halves, level), expr).toMatch(/let (_c\d+|k) = /);
      expect(expectValue(halves, AT), expr).toBeCloseTo(want, -50);
    }
  });

  it('takes the four forms of the proposal, and keeps a call or an operation as written', () => {
    const cases: [string, RegExp, number][] = [
      ['exp(100.)', /let _c\d+ = 100\.0;[^]*exp\(_c\d+\)/, Math.exp(100)],
      ['10. ** 40.', /let _c\d+ = 40\.0;[^]*pow\(10\.0, _c\d+\)/, 1e40],
      ['3e38 * 10.', /let _c\d+ = 3e\+38;[^]*\(_c\d+ \* 10\.0\)/, 3e39],
      ['3e38 + 3e38', /let _c\d+ = 3e\+38;[^]*\(_c\d+ \+ 3e\+38\)/, 6e38],
      ['3e38 * 10. + uv.x', /let _c\d+ = 3e\+38;[^]*\(\(_c\d+ \* 10\.0\) \+ uv\.x\)/, 3e39 + AT],
    ];
    for (const [expr, wgsl, want] of cases) {
      const halves = takeForm(expr);
      for (const level of LEVELS) expect(wgslAt(halves, level), `${expr} ${level}`).toMatch(wgsl);
      const { tree, js } = valueAt(halves, AT);
      expect(tree, expr).toBe(want);
      expect(js, expr).toBe(want);
    }
  });

  it('writes no literal past the range into the WGSL', () => {
    for (const expr of ['3e38 * 10.', '3e38 + 3e38', 'uv.x + 3e38 * 10.', '(3e38 * 10.) * 0.']) {
      const halves = takeForm(expr);
      for (const level of LEVELS)
        expect(wgslAt(halves, level), expr).not.toMatch(/3e\+39|6e\+38\)/);
    }
  });
});

describe('a literal past the range stays refused in every placement (change 0168, P4)', () => {
  const LITERAL =
    '1e+40 is outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.';

  it('refuses 1e40 and -1e40 in a function, in both halves', () => {
    for (const body of ['y = 1e40', 'y = -1e40', 'y = y + 1e40', 'y = 1e40 + y']) {
      bothRefuse(fs(body), TS_CODES.TYPE_MISMATCH, LITERAL);
    }
    bothRefuse(fs('const k = 1e40\n  y = k'), TS_CODES.TYPE_MISMATCH, LITERAL);
  });

  it('refuses 1e40 in a module constant and a module variable, in both halves', () => {
    for (const declare of ['const K', 'let V']) {
      bothRefuse(
        formEntry(`${declare.slice(-1)}`, '', `${declare}: f32 = 1e40;`),
        TS_CODES.TYPE_MISMATCH,
        LITERAL,
      );
    }
  });
});

describe('an f32 operation past the range, written at module scope', () => {
  const sentence = (text: string, value: string): string =>
    `"${text}" is about ${value}, outside the range of f32 (about ±3.4e38), and there is no ` +
    'wider type here for it to take.';

  it('keeps the refusal of a module constant and of a module variable, in both halves', () => {
    const cases: [string, string, string][] = [
      ['1e30 * 1e30', '1e30 * 1e30', '1e+60'],
      ['exp(100.)', 'exp(100.)', '2.69e+43'],
      ['10. ** 40.', '10. ** 40.', '1e+40'],
      ['3e38 * 10.', '3e38 * 10.', '3e+39'],
      ['3e38 + 3e38', '3e38 + 3e38', '6e+38'],
    ];
    for (const [form, text, value] of cases) {
      for (const [declare, read] of [
        ['const K', 'K'],
        ['let V', 'V'],
      ] as const) {
        bothRefuse(
          formEntry(read, '', `${declare}: f32 = ${form};`),
          TS_CODES.TYPE_MISMATCH,
          sentence(text, value),
        );
      }
    }
  });
});

describe('an f32 constant expression that Tint takes (#374)', () => {
  it('takes what Tint takes, and leaves the one value the readings part on to Tint', () => {
    for (const [body, consts] of [
      ['y = y + K * K', 'const K: f32 = 1e19'],
      ['y = y + 1e-30 * 1e-30', ''],
      ['y = y + 1e38 * 3.4028234', ''],
      ['y = y + K * 1.', 'const K: f32 = 3.4e38'],
      ['y = y + 1e38 * 3.40282348', ''],
      ['const d = f64(1e30)\n  y = f32(d * d * 1e-30 * 1e-30)', ''],
    ] as const) {
      const src = fs(body, consts);
      expect(errorsOf(src), body).toEqual([]);
      expect(editorOf(src), body).toEqual([]);
    }
  });
});
