import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';

const STRING =
  'typeshade TS8002: A string has no GPU representation: there is nothing for it to be at run time. Text that picks between cases is a key type, a union of string literals such as "a" | "b", whose values the GPU holds as ids.';
const LACKS =
  "typescript 2366: Function lacks ending return statement and return type does not include 'undefined'.";

describe('a nullable implicit return is the function’s own result, not a function type in it (Rules 7.10, 12.7)', () => {
  it('keeps TypeScript’s missing return of a function whose result is a function type with a nullable result', () => {
    const halves = bothHalves(
      `"use typeshade";\nfunction f(k: f32): (x: string) => f32 | null {\n  if (k > 0.) {\n    return (x: string) => 1.;\n  }\n}\n`,
    );
    expect(halves.compiler).toEqual([STRING]);
    expect(halves.editor).toEqual([LACKS, STRING]);
  });
});
