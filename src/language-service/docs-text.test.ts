import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : 1))))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('4b5b9728d97f8a78e843a39e0dec542f73e72df24249413662b8d6547924f64b');
  });
});
