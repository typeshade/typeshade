import { describe, expect, it } from 'bun:test';
import { FUNCTION_FAMILIES, FUNCTION_TEXTS } from './index.js';

describe('the families of the function texts', () => {
  it('hold each name in one family only, so that no text replaces another', () => {
    const names = Object.values(FUNCTION_FAMILIES).flatMap((texts) => Object.keys(texts));
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
    expect(Object.keys(FUNCTION_TEXTS).sort()).toEqual([...names].sort());
  });
});
