import { describe, expect, it } from 'bun:test';
import { similarName } from './unknown-names.js';

describe('similarName offers a candidate only inside two bounds of spelling', () => {
  it('offers no candidate whose length differs by more than a third of the name', () => {
    expect(similarName('abcdef', [['abcdefghi']])).toBeUndefined();
    expect(similarName('abcdef', [['abcdefgh']])).toBe('abcdefgh');
  });

  it('offers no candidate whose distance is above two fifths of the name length', () => {
    expect(similarName('abcde', [['abxde']])).toBe('abxde');
    expect(similarName('abcde', [['axyde']])).toBeUndefined();
  });
});
