// Verifies: Rule 12.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { writtenSentence } from './written-sentence.js';

const RENAMES = new Map([
  ['array_', 'array'],
  ['vec3_', 'vec3'],
  ['lib_g', 'g'],
]);

describe('a sentence in the names the author wrote', () => {
  it.each([
    [
      'vec3_ is not vec3, and array_ is no array.',
      'vec3 is not builtin vec3, and array is no array.',
    ],
    ['vec3_ is not vec3.', 'vec3 is not builtin vec3.'],
  ])('marks the builtin when both types appear: %s', (message, expected) => {
    expect(writtenSentence(message, RENAMES)).toBe(expected);
  });

  it('drops a suggestion of the name that the author wrote', () => {
    expect(writtenSentence('Unknown function "vec3_". Did you mean "vec3"?', RENAMES)).toBe(
      'Unknown function "vec3".',
    );
  });

  it('drops such a suggestion for a name that is no scalar and no vector', () => {
    expect(writtenSentence('Unknown type "array_". Did you mean "array"?', RENAMES)).toBe(
      'Unknown type "array".',
    );
  });

  it('does not mark a name inside an edit to write', () => {
    expect(writtenSentence('vec3_ is wrong: write "Box<vec3>".', RENAMES)).toBe(
      'vec3 is wrong: write "Box<vec3>".',
    );
  });

  it('does not mark a call', () => {
    expect(writtenSentence('vec3_ is what vec3(1.) does not make.', RENAMES)).toBe(
      'vec3 is what vec3(1.) does not make.',
    );
  });

  it('adds no mark when only one of the two appears', () => {
    expect(writtenSentence('array_ has no field.', RENAMES)).toBe('array has no field.');
    expect(writtenSentence('vec3 has no field.', RENAMES)).toBe('vec3 has no field.');
  });

  it('adds no mark for a renamed name that is no library type', () => {
    expect(writtenSentence('lib_g is not g.', RENAMES)).toBe('g is not g.');
    expect(writtenSentence('lib_g_k is not g_k.', RENAMES)).toBe('g_k is not g_k.');
    expect(writtenSentence('lib_g_k is not g.', RENAMES, new Set(['lib_g_k']))).toBe(
      'lib_g_k is not g.',
    );
  });
});
