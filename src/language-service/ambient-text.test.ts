import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(719808);
    expect(sha256(SHADE_DTS)).toBe(
      '97de32c01d80966c28a1eb6e82fa6a3e280310bc25aa0a117eedd271a54d371d',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '776423329ab304365e488c384b8539a146a715b2b09182279aa60a64eff4418e',
    );
  });
});
