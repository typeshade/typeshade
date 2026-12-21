import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : 1))))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('291a668e45b4e140adadd55e2d98bda89c970ad780275b9f9981d87d278e057e');
  });
});
