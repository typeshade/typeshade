import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as docs from './docs.js';

describe('language service documentation text', () => {
  it('keeps every export of docs.ts identical', () => {
    const sha256 = createHash('sha256').update(JSON.stringify(docs)).digest('hex');
    expect(Object.keys(docs)).toHaveLength(15);
    expect(sha256).toBe('3c2c213ca65c561da56485b151d22e27f460d522efa957c756f8b8f9ff1055cf');
  });
});
