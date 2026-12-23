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
    expect(sha256).toBe('e8005803ca10747502c1f5c75524754700de7a2c6710d41d93b6083a232708cf');
  });
});
