import { describe, expect, it } from 'bun:test';
import { extentsAgree } from './shape.js';

describe('a matrix size that the specification writes with letters', () => {
  it('takes any size where the letters differ, and a square one where they are one letter', () => {
    expect(extentsAgree('RxC', '2x3')).toBe(true);
    expect(extentsAgree('CxC', '3x3')).toBe(true);
    expect(extentsAgree('CxC', '2x3')).toBe(false);
    expect(extentsAgree('2x3', '3x2')).toBe(false);
  });
});
