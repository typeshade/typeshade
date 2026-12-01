// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const fs = (body: string, type: 'u32' | 'i32' = 'u32') => `"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let x: ${type} = ${type}(uv.x)
  ${body}
  return vec4(f32(x), 0., 0., 1.)
}
`;

const RANGE = 'a 32-bit integer has no bit to shift into.';

describe('a shift amount of 32 or more (#71)', () => {
  it('refuses a compound shift by 32, in the words the binary path uses', () => {
    expect(errorsOf(fs('x <<= 32'))).toEqual([
      `${TS_CODES.TYPE_MISMATCH} A shift amount must be between 0 and 31, got 32: ${RANGE}`,
    ]);
    expect(errorsOf(fs('x >>= 40', 'i32'))).toEqual([
      `${TS_CODES.TYPE_MISMATCH} A shift amount must be between 0 and 31, got 40: ${RANGE}`,
    ]);
    expect(errorsOf(fs('x <<= -1'))).toEqual([
      `${TS_CODES.TYPE_MISMATCH} A shift amount must be between 0 and 31, got -1: ${RANGE}`,
    ]);
  });

  it('refuses a shift expression by 33, and by an expression that folds to 32', () => {
    expect(errorsOf(fs('x = x >> 33'))).toEqual([
      `${TS_CODES.TYPE_MISMATCH} A shift amount must be between 0 and 31, got 33: ${RANGE}`,
    ]);
    expect(errorsOf(fs('x = x >> (16 + 16)'))).toEqual([
      `${TS_CODES.TYPE_MISMATCH} A shift amount must be between 0 and 31, got 32: ${RANGE}`,
    ]);
  });

  it('refuses a constant the author spelled through a const', () => {
    const errors = errorsOf(`"use typeshade";
const BITS: u32 = 32;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const x: u32 = u32(uv.x) << BITS;
  return vec4(f32(x), 0., 0., 1.);
}
`);
    expect(errors[0]).toBe(
      `${TS_CODES.TYPE_MISMATCH} A shift amount must be between 0 and 31, got 32: ${RANGE}`,
    );
  });

  it('takes 0 and 31, the whole range a 32-bit integer has', () => {
    for (const body of ['x = x >> 31', 'x <<= 0', 'x = x << 31', 'x >>= 31']) {
      expect(errorsOf(fs(body)), body).toEqual([]);
    }
  });

  it('leaves a run-time amount alone', () => {
    expect(errorsOf(fs('x = x << u32(uv.y)'))).toEqual([]);
    expect(errorsOf(fs('x <<= u32(uv.y)'))).toEqual([]);
  });
});

describe('a constant vector shift amount with a component of 32 or more (#241)', () => {
  const vec = (body: string, type: 'vec2u' | 'vec2i' = 'vec2u') => `"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let x: ${type} = ${type}(${type === 'vec2u' ? 'u32' : 'i32'}(uv.x), 1);
  ${body};
  return vec4(f32(x.x), 0., 0., 1.);
}
`;
  const editorOf = (src: string): string[] => {
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', src);
    return service.getDiagnostics('a.ts').map((d) => `${String(d.code)} ${d.message}`);
  };
  const refused = (got: number) =>
    `${TS_CODES.TYPE_MISMATCH} A shift amount must be between 0 and 31, got ${String(got)}: ${RANGE}`;

  it('refuses a component out of range, in both halves, with the scalar sentence', () => {
    const cases: [string, number, ('vec2u' | 'vec2i')?][] = [
      ['x = x << vec2u(32, 1)', 32],
      ['x = x >> vec2u(33)', 33],
      ['x = x << (vec2u(16) + vec2u(16, 0))', 32],
      ['x = x << vec2i(-1, 2)', -1, 'vec2i'],
    ];
    for (const [body, got, type] of cases) {
      const src = vec(body, type);
      expect(errorsOf(src), body).toEqual([refused(got)]);
      expect(editorOf(src), body).toEqual([refused(got)]);
    }
  });

  it('takes a vector of amounts in range, and one that is not constant', () => {
    for (const body of ['x = x << vec2u(31, 0)', 'x = x << vec2u(u32(uv.y), 40)']) {
      const src = vec(body);
      expect(errorsOf(src), body).toEqual([]);
      expect(editorOf(src), body).toEqual([]);
    }
  });
});
