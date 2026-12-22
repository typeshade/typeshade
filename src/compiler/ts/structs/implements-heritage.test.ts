import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

describe('a class that implements an interface', () => {
  it('takes a generic class that implements a generic interface', () => {
    const halves = bothTake(`"use typeshade";
interface Box<T> { get(): T }
class Cell<T> implements Box<T> { v: T; constructor(v: T) { this.v = v; } get(): T { return this.v; } }
function t(s: Box<f32>): f32 { return s.get(); }
@fragment export function fs(): vec4 { return vec4(t(new Cell<f32>(3.)), 0., 0., 1.); }`);
    expect(halves.result.eval('fs', [])).toEqual([3, 0, 0, 1]);
  });

  it('refuses a qualified implements once, at the interface its namespace holds', () => {
    bothRefuse(
      `"use typeshade";
namespace n { export interface B { get(): f32 } }
class C implements n.B { get(): f32 { return 1.; } }
@fragment export function fs(): vec4 { return vec4(new C().get(), 0., 0., 1.); }`,
      'TS8014',
      'A namespace holds functions, constants, classes and namespaces; a type inside "n" has no ' +
        'flattened form. Declare it at the top level of the file.',
    );
  });
});
