import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(895688);
    expect(sha256(SHADE_DTS)).toBe(
      'd7ed4d47e9c83197e3e0c0c0dde2705781c3fd28d07cc8718d82cfa08707d2f0',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '776423329ab304365e488c384b8539a146a715b2b09182279aa60a64eff4418e',
    );
  });
});
