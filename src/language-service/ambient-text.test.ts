import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(839786);
    expect(sha256(SHADE_DTS)).toBe(
      '521e0c0c0eff9d4f5f6725bfe401cdc499c9f07a9239e1e6e87c4d58761d42ee',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '3ed922cef58ba60c44597e5d9c05a2d99e8c5314c4e32ffe00654c6fe28ef1b4',
    );
  });
});
