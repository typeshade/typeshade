import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : 1))))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('c5313e459068abcc43c6d642c37d7d666151a4d875be7e147d8de31ab98b48fb');
  });
});
