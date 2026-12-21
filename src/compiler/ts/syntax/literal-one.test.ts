import { describe, expect, it } from 'vitest';
import { literalOne } from './literal-one.js';

describe('literalOne', () => {
  it('gives a parsed numeric literal 1, which a reader of written numbers reads as 1', () => {
    const one = literalOne();
    expect(one.text).toBe('1');
    expect(one.getSourceFile().text).toBe('1');
  });
});
