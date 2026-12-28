// Verifies: Rule 8.18, Rule 12.7
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';

const CLASS = 'class C<U> { static m<T extends f32>(a: T): f32 { return a * 5.; } }\n';

const adding = (top: string, first: string, call: string): string =>
  `"use typeshade";\n${CLASS}${top}export function f(x: f32): f32 { ${first} let s = 1.; s += ${call}; return s; }\n`;

describe('a call of a generic function that has no instance is never dropped (issue #3339)', () => {
  it.each([
    ['a const of the module', 'const g = C.m;\n', '', 'g'],
    ['a local const', '', 'const g = C.m;', 'g'],
    ['a static field', 'class H { static k = C.m; }\n', '', 'H.k'],
  ])('through %s', (_, top, first, name) => {
    bothRefuse(
      adding(top, first, `${name}(x)`),
      'TS8004',
      `"${name}" is not a function that can be called here.`,
    );
  });
});
