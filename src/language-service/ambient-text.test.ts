import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(839858);
    expect(sha256(SHADE_DTS)).toBe(
      '65803025de4ef1616ff3d6edf7f8d14a40020ab7924a959123c151c24a054d3d',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '3ed922cef58ba60c44597e5d9c05a2d99e8c5314c4e32ffe00654c6fe28ef1b4',
    );
  });
});
