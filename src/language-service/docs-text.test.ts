import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : 1))))
      .digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('7c11af5ce01bad23c66c6a26fb4afe760d9a53e57a972e335a625dee7ac852a6');
  });
});
