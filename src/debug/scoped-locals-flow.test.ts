// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { NOT_YET, stops, UNKNOWN } from '../testing/debug-stops.js';

const read = (all: ReturnType<typeof stops>) => all.map((s) => [s.mark, s.watch]);

describe('a name has a value only where its declaration has run (Rule 3.2)', () => {
  it('a switch clause does not read what an earlier trip declared in another clause', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  let x = 1.;
  for (let i: i32 = 0; i < 2; i++) {
    switch (i) {
      case 0:
        let x = 7.;
        a += x; // A
        break;
      default:
        a += 2.; // D
        break;
    }
  }
  return a + x; // E
}`,
    );
    expect(read(got)).toEqual([
      ['A', { x: 7 }],
      ['D', { x: NOT_YET('f', 'x') }],
      ['E', { x: 1 }],
    ]);
  });

  it('a loop body and a continue before the declaration start each trip undeclared', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  for (let i: i32 = 0; i < 3; i++) {
    if (i == 1) {
      continue; // C
    }
    let x = f32(i); // P
    a += x; // A
  }
  return a;
}`,
    );
    const early = { x: NOT_YET('f', 'x') };
    expect(read(got)).toEqual([
      ['P', early],
      ['A', { x: 0 }],
      ['C', early],
      ['P', early],
      ['A', { x: 2 }],
    ]);
  });

  it('a pause on a for statement lists the names whose initializer has run', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  let s = a;
  for (let i = 0, j = 5; i < 2; i++) { // F
    s += f32(j);
  }
  return s;
}`,
      { watch: ['i', 'j'] },
    );
    const i = NOT_YET('f', 'i');
    const j = NOT_YET('f', 'j');
    expect(read(got)).toEqual([
      ['F', { i, j }],
      ['F', { i: 0, j }],
      ['F', { i: 0, j: 5 }],
      ['F', { i: 0, j: 5 }],
      ['F', { i: 1, j: 5 }],
    ]);
  });

  it('a pause on a for statement before its initializer has run', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  let i = 100.;
  for (let k: i32 = 0; k < 2; k++) {
    for (let i = 0; i < 1; i++) { // F
      a += f32(i);
    }
  }
  return a + i; // E
}`,
      { watch: ['i'] },
    );
    const early = { i: NOT_YET('f', 'i') };
    const trip = [
      ['F', early],
      ['F', early],
      ['F', { i: 0 }],
    ];
    expect(read(got)).toEqual([...trip, ...trip, ['E', { i: 100 }]]);
  });

  it('a linked program lists a local under the name its file writes', () => {
    const lib = `"use typeshade";
const h: f32 = 6.;
export function g(x: f32): f32 { return x + h; }`;
    const main = `import { g } from "../lib/a";
export function f(a: f32): f32 {
  let h = a;
  {
    let h = g(a); // P
    a += h; // A
  }
  return a + h; // B
}`;
    const readDocument = (f: string) => (f === 'lib/a.ts' ? lib : undefined);
    const got = stops(main, {
      watch: ['h'],
      halves: { fileName: 'app/main.ts', compile: { readDocument } },
    });
    expect(read(got)).toEqual([
      ['P', { h: NOT_YET('f', 'h') }],
      ['A', { h: 8 }],
      ['B', { h: 2 }],
    ]);
    expect(got.map((s) => s.frames[0])).toEqual([{ a: 2 }, { a: 2, h: 8 }, { a: 10, h: 2 }]);
  });

  it('a linked program with a private function and a shorthand of the name', () => {
    const lib = `"use typeshade";
function h(v: f32): f32 { return v; }
export function g(x: f32): f32 { return h(x); }`;
    const main = `import { g } from "../lib/a";
interface S { h: f32 }
export function f(a: f32): f32 {
  const s: S = { h: g(a) };
  const { h } = s;
  return h + a; // R
}`;
    const readDocument = (f: string) => (f === 'lib/a.ts' ? lib : undefined);
    const got = stops(main, {
      watch: ['h', 'v'],
      halves: { fileName: 'app/main.ts', compile: { readDocument } },
    });
    expect(read(got)).toEqual([['R', { h: 2, v: UNKNOWN('v') }]]);
  });
});
