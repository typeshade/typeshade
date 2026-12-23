import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(832676);
    expect(sha256(SHADE_DTS)).toBe(
      '5c164de2bc51fef31a3b961c8152997b27b43961087cb4af11d7b226f1358efc',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '776423329ab304365e488c384b8539a146a715b2b09182279aa60a64eff4418e',
    );
  });
});
