import { afterAll, describe, expect, it } from 'vitest';
import { mock } from 'bun:test';
import * as spellingModule from '../../core/backends/wgsl/spelling.js';
import { dslError } from '../../core/diagnostics/error.js';
import { wgslBackend } from '../../core/backends/wgsl.js';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';

const spellingReal = { ...spellingModule };
const throwingLit = (): string => {
  throw dslError('SD0017', 'f32 literal Infinity');
};
mock.module('../../core/backends/wgsl/spelling.js', () => ({ ...spellingReal, lit: throwingLit }));
const realLiteral = wgslBackend.literal;
wgslBackend.literal = throwingLit;
afterAll(() => {
  wgslBackend.literal = realLiteral;
});

const BACKEND_THROW = `
"use typeshade";
export const K: f32 = 1.;
`;

const BACKEND_THROW_READ = `
"use typeshade";
export const K: f32 = 1.;
export function f(): f32 { return K * 2.; }
`;

describe('compile() with an emitter that throws', () => {
  it('converts a backend throw on a front-end-clean module into a BACKEND diagnostic', () => {
    let s: ReturnType<typeof compile> | undefined;
    expect(() => {
      s = compile(BACKEND_THROW);
    }).not.toThrow();
    expect(s!.diagnostics.map((d) => [d.code, d.category])).toEqual([[TS_CODES.BACKEND, 'error']]);
    expect(s!.diagnostics[0]!.message).toMatch(/Backend emit failed/);
    expect(s!.diagnostics[0]!.message).toMatch(/SD0017/);
    expect(s!.diagnostics[0]!.line).toBe(2);
    expect(s!.wgsl).toBeUndefined();
    expect(s!.glsl).toBeUndefined();
    expect(() => s!.eval('K')).toThrow(/Backend emit failed/);
  });

  it('reports an emitModule throw on a const a function reads, instead of emitting the functions alone', () => {
    const s = compile(BACKEND_THROW_READ);
    expect(s.diagnostics.map((d) => [d.code, d.category])).toEqual([[TS_CODES.BACKEND, 'error']]);
    expect(s.diagnostics[0]!.message).toMatch(/SD0017/);
    expect(s.wgsl).toBeUndefined();
    expect(s.glsl).toBeUndefined();
    expect(() => s.eval('f')).toThrow(/Backend emit failed/);
  });

  it('reports a backend throw the front end already caught as that same diagnostic, once', () => {
    const s = compile(`"use typeshade";\nexport function f(): f32 { return 1.; }`);
    expect(s.diagnostics.map((d) => d.code)).toEqual([TS_CODES.BACKEND]);
    expect(s.wgsl).toBeUndefined();
    expect(s.glsl).toBeUndefined();
  });
});
