import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';

const USE = '"use typeshade"\n';

describe('a return sentence names the function as the author wrote it (CMP-007, Rule 12.5)', () => {
  it('names a local function declaration, not its emitted name', () => {
    bothRefuse(
      `${USE}export function g(x: f32): f32 { function t(a: f32): f32 { return true; } return t(x); }`,
      'TS8003',
      'Function "t" return type mismatch: declared f32, got bool.',
    );
  });

  it('names a local arrow function, not its emitted name', () => {
    bothRefuse(
      `${USE}export function g(x: f32): f32 { const t = (a: f32): f32 => true; return t(x); }`,
      'TS8003',
      'Function "t" return type mismatch: declared f32, got bool.',
    );
  });

  it('names a function of a namespace as it is written outside the namespace', () => {
    bothRefuse(
      `${USE}namespace N { export function t(a: f32): f32 { return true; } }\nexport function g(x: f32): f32 { return N.t(x); }`,
      'TS8003',
      'Function "N.t" return type mismatch: declared f32, got bool.',
    );
  });
});
