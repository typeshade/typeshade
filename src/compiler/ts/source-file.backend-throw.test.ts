import { describe, expect, it } from 'vitest';
import { mock } from 'bun:test';
import * as spellingModule from '../../core/backends/wgsl/spelling.js';
import { dslError } from '../../core/diagnostics/error.js';
import { compileTsSource } from './index.js';
import { TS_CODES } from './codes.js';

const spellingReal = { ...spellingModule };
mock.module('../../core/backends/wgsl/spelling.js', () => {
  const actual = spellingReal;
  return {
    ...actual,
    lit: (): string => {
      throw dslError('SD0017', 'f32 literal Infinity');
    },
  };
});

describe('compileTsSource() with an emitter that throws', () => {
  it('reports an emitModule throw as one BACKEND error and no wgsl, never the functions alone', () => {
    const result = compileTsSource(
      `"use typeshade";\nexport const K: f32 = 1.;\nexport function f(): f32 { return K; }`,
    );
    expect(result.diagnostics.map((d) => [d.code, d.category])).toEqual([
      [TS_CODES.BACKEND, 'error'],
    ]);
    expect(result.diagnostics[0]!.message).toMatch(/SD0017/);
    expect(result.wgsl).toBeUndefined();
    expect(result.funcs.map((f) => f.name)).toEqual(['f']);
  });
});
