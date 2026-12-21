import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_NAMES, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('ambient library text', () => {
  it('keeps SHADE_DTS byte-identical', () => {
    expect(SHADE_DTS.length).toBe(714940);
    expect(sha256(SHADE_DTS)).toBe(
      '96e94ef6458ec67b3bdccad61f68b2f24440ee79846364e2dd7b290c828d4a10',
    );
  });

  it('keeps the exported name lists identical', () => {
    expect(sha256(JSON.stringify([WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES]))).toBe(
      '776423329ab304365e488c384b8539a146a715b2b09182279aa60a64eff4418e',
    );
  });
});
