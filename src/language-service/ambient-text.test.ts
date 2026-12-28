import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(834653);
    expect(sha256(SHADE_DTS)).toBe(
      '3ccd45e220ec0e5fc95ebb8eefeeb77f4c69bcc0fff464d316982c7dce5a5331',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '3ed922cef58ba60c44597e5d9c05a2d99e8c5314c4e32ffe00654c6fe28ef1b4',
    );
  });
});
