import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import * as docs from './docs.js';

const byName = (_key: string, value: unknown): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : Array.isArray(value)
      ? [...value].sort()
      : value;

describe('language service documentation text', () => {
  it('keeps every text of docs.ts identical, in any order of the names', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify({ ...docs }, byName))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('b72de6861d0b580f6f9470bb8e25a0a0a48c502d41739ba63b6af62904682a58');
  });
});
