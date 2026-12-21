import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';

const program = (test: string): string => `"use typeshade";
class B {
  x: f32;
}
@fragment export function fs(): vec4 {
  const b = new B();
  return vec4(${test} ? 1. : 0., 0., 0., 1.);
}
`;

describe('a run-time type test is refused with the reason, in both halves', () => {
  it('"instanceof" says a struct carries no type tag', () => {
    bothRefuse(
      program('b instanceof B'),
      'TS8099',
      '"instanceof" asks what a value is at run time. A struct on the GPU is its fields and ' +
        'nothing else — no type tag to read — and every call this file emits is resolved at ' +
        'compile time, so a base-typed value is its base. Give the struct a field saying which ' +
        'kind it holds, and branch on that.',
    );
  });

  it('"in" says the fields of a struct are known from its type', () => {
    bothRefuse(
      program("'x' in b"),
      'TS8099',
      '"in" asks which fields a value has at run time. A struct on the GPU has exactly the ' +
        'fields its type declares, known at compile time, so the answer is already in the type: ' +
        'write the field access.',
    );
  });
});
