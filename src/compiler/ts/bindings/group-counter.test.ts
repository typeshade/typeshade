// Verifies: Rule 6.1, Rule 6.7
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const STRUCTS = 'class A { t: f32 = 0. }\n';
const USER = '@compute([1]) export function main() { let x = 0.; }\n';

const program = (decls: string): string => `${USE}${STRUCTS}${decls}\n${USER}`;

describe('one counter for each group (change 0190, Decision 3)', () => {
  it('gives the declare bindings slots 0 and 1 of group 0 when a call form sits in group 1', () => {
    const wgsl = bothTake(
      program(
        'const a = uniform<A>({ group: 1, binding: 0 });\ndeclare const b: uniform<A>;\ndeclare const c: uniform<A>;',
      ),
    ).result.wgsl!;
    expect(wgsl).toContain('@group(1) @binding(0) var<uniform> a');
    expect(wgsl).toContain('@group(0) @binding(0) var<uniform> b');
    expect(wgsl).toContain('@group(0) @binding(1) var<uniform> c');
  });

  it('gives a call form with a group and no binding the next slot of that group', () => {
    const wgsl = bothTake(
      program(
        'declare const b: uniform<A>;\nconst a = uniform<A>({ group: 1 });\ndeclare const c: uniform<A>;',
      ),
    ).result.wgsl!;
    expect(wgsl).toContain('@group(0) @binding(0) var<uniform> b');
    expect(wgsl).toContain('@group(1) @binding(0) var<uniform> a');
    expect(wgsl).toContain('@group(0) @binding(1) var<uniform> c');
  });

  it('counts a group<1, …> binding before a call form of group 1 with no binding', () => {
    const wgsl = bothTake(
      program('declare const c: group<1, uniform<A>>;\nconst a = uniform<A>({ group: 1 });'),
    ).result.wgsl!;
    expect(wgsl).toContain('@group(1) @binding(0) var<uniform> c');
    expect(wgsl).toContain('@group(1) @binding(1) var<uniform> a');
  });

  it('keeps the written group<…> in the const remedy of a let binding', () => {
    const text =
      '"c" is a storage binding, and a binding is declared const: write ' +
      '"declare const c: group<1, storage<A, "read_write">>". ' +
      "A storage binding's access mode is its second type argument, not the declaration keyword.";
    bothRefuse(program('declare let c: group<1, storage<A, "read_write">>;'), 'TS8099', text);
  });

  it('refuses a group that does not fit an i32', () => {
    const text =
      'group<G, T> takes G up to 2147483647, the largest i32. Write "declare const obj: group<1, uniform<Obj>>".';
    bothRefuse(program('declare const c: group<2147483648, uniform<A>>;'), 'TS8028', text);
    bothRefuse(program('declare const c: group<4294967295, uniform<A>>;'), 'TS8028', text);
    expect(
      bothTake(program('declare const c: group<2147483647, uniform<A>>;')).result.wgsl,
    ).toContain('@group(2147483647) @binding(0) var<uniform> c');
  });

  it('reports one refusal for a field of group<…>', () => {
    bothRefuse(
      program('class B { g: group<1, f32> = 0. }'),
      'TS8002',
      'group<G, T> marks a binding of a declare statement. It is not a type of a local variable, a parameter or a field.',
    );
  });
});
