import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : 1))))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('04a7c1edcff00fb07355c0f09146baa90f4143ab2947c90ac9d88ffe4b2ab2df');
  });
});
