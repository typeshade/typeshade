// Verifies: Rule 12.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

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

const PAST = (text: string, value: string): string =>
  `${TS_CODES.TYPE_MISMATCH} "${text}" is about ${value}, outside the range of f32 ` +
  `(about ±3.4e38), and there is no wider type here for it to take.`;

describe('an f32 constant expression past the range (#374)', () => {
  it('refuses arithmetic over literals and over consts, in both halves', () => {
    const cases: [string, string, string, string][] = [
      ['y = y + 1e30 * 1e30', '', '1e30 * 1e30', '1e+60'],
      ['y = y + K', 'const K: f32 = 1e30 * 1e30', '1e30 * 1e30', '1e+60'],
      ['y = y + K * K', 'const K: f32 = 1e30', 'K * K', '1e+60'],
      ['y = y + -1e30 * 1e30', '', '-1e30 * 1e30', '-1e+60'],
      ['y = y + 1e30 / 1e-30', '', '1e30 / 1e-30', '1e+60'],
      ['y = y + (K + K)', 'const K: f32 = 2e38', 'K + K', '4e+38'],
      ['v = v + vec2(1e30) * 1e30', '', 'vec2(1e30) * 1e30', '1e+60'],
    ];
    for (const [body, consts, text, value] of cases) {
      const src = fs(body, consts);
      expect(errorsOf(src), body).toEqual([PAST(text, value)]);
      expect(editorOf(src), body).toEqual([PAST(text, value)]);
    }
  });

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
