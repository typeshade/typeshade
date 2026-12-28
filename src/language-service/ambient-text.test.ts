import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(834637);
    expect(sha256(SHADE_DTS)).toBe(
      '13a82d26fa45427057e543f8c8e9b10a22036d5d8428ff501715ba89a5f1dbf7',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '3ed922cef58ba60c44597e5d9c05a2d99e8c5314c4e32ffe00654c6fe28ef1b4',
    );
  });
});
