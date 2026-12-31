// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const list = (count: number, one: (i: number) => string, between: string): string =>
  Array.from({ length: count }, (_, i) => one(i)).join(between);

const MIRRORED = 7;

const declared = (count: number): string =>
  `"use typeshade";
${list(
  count,
  (i) =>
    i === MIRRORED
      ? `interface K${i} { kind: "${i}"; a: f32; v: f32 }`
      : `interface K${i} { kind: "${i}"; v: f32; a: f32 }`,
  '\n',
)}
type K = ${list(count, (i) => `K${i}`, ' | ')};
`;

const madeAs = (at: number): string =>
  `function mk(x: f32): K { const r: K${at} = { kind: "${at}", v: x, a: 100. }; return r; }\n`;

const gives = (source: string, x: number, want: number): void => {
  takesAsTypeScript(source, 't', [x], want);
};

describe('a test narrows a union of many members to the member it names', () => {
  const places: readonly (readonly [number, number])[] = [
    [31, 30],
    [32, 0],
    [32, 31],
    [33, 32],
    [40, 7],
    [40, 39],
    [70, 64],
    [70, 69],
  ];

  it.each(places)('%i members, by === on member %i', (count, at) => {
    gives(
      `${declared(count)}${madeAs(at)}function area(k: K): f32 { if (k.kind === "${at}") { return k.v; } return -1.; }
export function t(x: f32): f32 { return area(mk(x)); }`,
      5,
      5,
    );
  });

  it.each(places)('%i members, after an early return, on member %i', (count, at) => {
    gives(
      `${declared(count)}${madeAs(at)}function area(k: K): f32 { if (k.kind !== "${at}") { return -1.; } return k.v; }
export function t(x: f32): f32 { return area(mk(x)); }`,
      5,
      5,
    );
  });

  it.each([31, 32, 33, 40])('%i members, by a switch with a case for each', (count) => {
    const cases = list(count, (i) => `case "${i}": return k.v + ${i}.;`, ' ');
    gives(
      `${declared(count)}${madeAs(count - 1)}function area(k: K): f32 { switch (k.kind) { ${cases} default: return -1.; } }
export function t(x: f32): f32 { return area(mk(x)); }`,
      5,
      5 + count - 1,
    );
  });
});

describe('the absent state of a union of many members keeps its own tag', () => {
  it.each([31, 32, 40])('%i members and undefined', (count) => {
    const source = `${declared(count)}${madeAs(count - 1)}function some(x: f32): K | undefined { if (x > 1.) { return undefined; } return mk(x); }
function area(k: K | undefined): f32 {
  if (k === undefined) { return -1.; }
  return k.kind === "${count - 1}" ? k.v : -2.;
}
export function t(x: f32): f32 { return area(some(x)); }`;
    gives(source, 0.5, 0.5);
    gives(source, 2, -1);
  });
});

describe('instanceof reads a union of many classes', () => {
  it.each([32, 33, 40])('%i classes', (count) => {
    const classes = list(count, (i) => `class C${i} { v: f32 = ${i}.; w${i}: f32 = 1.; }`, '\n');
    gives(
      `"use typeshade";
${classes}
type C = ${list(count, (i) => `C${i}`, ' | ')};
function mk(x: f32): C { if (x > 1.) { return new C0(); } return new C${count - 1}(); }
function area(c: C): f32 { if (c instanceof C${count - 1}) { return c.v; } return -1.; }
export function t(x: f32): f32 { return area(mk(x)); }`,
      0.5,
      count - 1,
    );
  });
});
