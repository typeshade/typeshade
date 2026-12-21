import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : 1))))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('90386301d8d3c2805f06ea6d059a43c2bb0975f2526fd16596f75b816f1d110b');
  });
});
