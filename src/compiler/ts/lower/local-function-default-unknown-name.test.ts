import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const inside = (body: string): string =>
  `"use typeshade"\nexport function g(x: f32): f32 {\n  ${body}\n}\n`;

describe('a default of a local function that reads a name nothing declares (OD-13)', () => {
  it('is refused at the default, though no call uses it', () => {
    bothRefuse(
      inside('const f = (a: f32 = nope): f32 => a; return f(3.);'),
      'TS8022',
      'Unknown identifier "nope".',
    );
  });

  it('is refused for a function declaration and an unknown call', () => {
    bothRefuse(
      inside('function f(a: f32 = nope): f32 { return a; } return f(3.);'),
      'TS8022',
      'Unknown identifier "nope".',
    );
    bothRefuse(
      inside('const f = (a: f32 = nopeFn(1.)): f32 => a; return f(3.);'),
      'TS8004',
      'Unknown function "nopeFn". Declare it in this file, or import it from another shader module.',
    );
  });

  it('is refused once where a call omits the default', () => {
    bothRefuse(
      inside('const f = (a: f32 = nope): f32 => a; return f();'),
      'TS8022',
      'Unknown identifier "nope".',
    );
  });

  it('is refused beside a local that the default does read', () => {
    bothRefuse(
      inside('const n: f32 = 1.; const f = (a: f32 = n + nope): f32 => a; return f(3.);'),
      'TS8022',
      'Unknown identifier "nope".',
    );
  });

  it('takes a default that reads a local, a later local or a local function, where every call passes it', () => {
    bothTake(inside('const n: f32 = 1.; const f = (a: f32 = n): f32 => a; return f(3.);'));
    bothTake(inside('function f(a: f32 = k): f32 { return a; } const k = 1.; return f(3.);'));
    bothTake(
      inside(
        'function h(): f32 { return 1.; } function f(a: f32 = h()): f32 { return a; } return f(3.);',
      ),
    );
    bothTake(inside('const f = (a: f32 = x): f32 => a; return f(3.);'));
  });
});
