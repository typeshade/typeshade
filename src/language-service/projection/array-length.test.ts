// Verifies: Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const CONSTANTS = `const A = 4;
const B = 3;
const N = A * B;
const U: u32 = 12;
const I: i32 = 12;
const length = A * B;
`;

const inFunction = (body: string, top = ''): string => `"use typeshade";
${CONSTANTS}${top}
export function f(i: i32): f32 {
  ${body}
}
`;

const hoverOf = (halves: ReturnType<typeof bothTake>, needle: string): string | undefined =>
  halves.hover(needle)?.replace(/```ts\n|\n```/g, '');

const LENGTHS = ['A * B', '(A * B)', 'A + B + 5', 'N', 'U', 'I', 'U * 1'];

describe('the editor takes a constant length whose type is no literal', () => {
  for (const length of LENGTHS) {
    const constant = [`new Array(${length}).fill(0.5)`, `new Float32Array(${length})`];
    for (const made of [...constant, `Array.from({ length: ${length} }, (_, j) => f32(j))`]) {
      it(`${made} in a function`, () => {
        const halves = bothTake(inFunction(`const xs = ${made};\n  return xs[i];`));
        expect(hoverOf(halves, 'xs =')).toBe('const xs: array<f32, 12>');
        expect(halves.result.wgsl).toContain('var xs: array<f32, 12>');
      });
    }
    for (const made of constant) {
      it(`${made} at module scope`, () => {
        const fixed = bothTake(inFunction('return xs[i];', `const xs = ${made};`));
        expect(hoverOf(fixed, 'xs =')).toBe('const xs: array<f32, 12>');
        const variable = bothTake(inFunction('xs[0] = 1.; return xs[i];', `let xs = ${made};`));
        expect(hoverOf(variable, 'xs =')).toBe('let xs: array<f32, 12>');
      });
    }
  }

  it('the shorthand { length }', () => {
    bothTake(inFunction('const xs = Array.from({ length }, (_, j) => f32(j));\n  return xs[i];'));
  });

  it('a class field with an annotated constant', () => {
    const halves = bothTake(
      inFunction(
        'const s = new S();\n  return s.xs[i];',
        'class S { xs = new Array(U).fill(0.5); }',
      ),
    );
    expect(hoverOf(halves, 'xs =')).toBe('(property) S.xs: array<f32, 12>');
  });

  it('a place that states the type: a declaration, a field, an argument, a return, an assignment', () => {
    const made = 'new Array(A * B).fill(0.5)';
    bothTake(inFunction(`const xs: array<f32, 12> = ${made};\n  return xs[i];`));
    bothTake(
      inFunction(
        'const s = new S();\n  return s.xs[i];',
        `class S { xs: array<f32, 12> = ${made}; }`,
      ),
    );
    bothTake(
      inFunction(`return h(${made});`, 'function h(a: array<f32, 12>): f32 { return a[0]; }'),
    );
    bothTake(inFunction('return h()[i];', `function h(): array<f32, 12> { return ${made}; }`));
    bothTake(inFunction(`let xs = new Array(12).fill(0.5);\n  xs = ${made};\n  return xs[i];`));
  });
});

describe('the length keeps its own readings in the editor', () => {
  it('shows the hover of a constant inside the length', () => {
    const halves = bothTake(inFunction('const xs = new Array(A * B).fill(0.5);\n  return xs[i];'));
    expect(hoverOf(halves, 'A * B).fill')).toBe('const A: f32');
    expect(hoverOf(halves, 'B).fill')).toBe('const B: f32');
  });

  it('refuses a written size that the length does not have', () => {
    bothRefuse(
      inFunction('const xs: array<f32, 13> = new Array(A * B).fill(0.5);\n  return xs[i];'),
      'TS8003',
      'Type mismatch: cannot let/const xs array<f32, 13> and array<f32, 12>. Types must match.',
    );
  });

  it('refuses an unknown name in the length', () => {
    bothRefuse(
      inFunction('const xs = new Array(A * Q).fill(0.5);\n  return 1.;'),
      'TS8022',
      'Unknown identifier "Q".',
    );
  });
});
