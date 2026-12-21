import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : 1))))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('24ea903ac5277b823f1701a070eb9378aa28cfa156cd6ff98f7a6d89827ace7f');
  });
});
