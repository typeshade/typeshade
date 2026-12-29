// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const program = (body: string): string => `"use typeshade";
interface P { a: f32; b: f32; }
let gx: array<P, 2> = [{ a: 1., b: 2. }, { a: 3., b: 4. }];
function same(p: P): P { return p; }
function swap(): void { [gx[0], gx[1]] = [gx[1], gx[0]]; }
function maySwap(x: f32): void { if (x > 0.) { swap(); } }
function renew(): void { gx = [{ a: 5., b: 6. }, { a: 7., b: 8. }]; }
function w0(): void { gx[0].a = 8.; }
function w1(): void { gx[1].a = 9.; }
function swapAndWrite(): void { swap(); w1(); }
function swapAt(i: i32, j: i32): void { [gx[i], gx[j]] = [gx[j], gx[i]]; }
function pass(): void { for (let i = 0; i < 1; i++) { [gx[i], gx[i + 1]] = [gx[i + 1], gx[i]]; } }
function twice(): void { swap(); swap(); }
function onOnePath(x: f32): void { if (x > 0.) { swap(); w1(); } }
function taken(): P { const p = same(gx[0]); swap(); return p; }
export function t(x: f32): f32 { ${body} }
`;

const agrees = (body: string, want: number): void => {
  expect(typescriptValue(program(body), 't', [1])).toBe(want);
  takesAsTypeScript(program(body), 't', [1], want);
};

describe('a name of a call that gives back an element which a swap moves', () => {
  it.each([
    ['swap(); w1();', 'w1', 'gx[0]'],
    ['maySwap(x); w1();', 'w1', 'gx[0]'],
    ['swap(); swap(); w0();', 'w0', 'gx[0]'],
    ['swapAndWrite();', 'swapAndWrite', 'gx[0]'],
    ['swap(); w0();', 'w0', 'gx[1]'],
    ['swapAt(0, 1); w1();', 'w1', 'gx[0]'],
    ['pass(); w1();', 'w1', 'gx[0]'],
    ['for (let i = 0; i < 3; i++) { swap(); } w1();', 'w1', 'gx[0]'],
    ['twice(); w0();', 'w0', 'gx[0]'],
    ['onOnePath(x);', 'onOnePath', 'gx[0]'],
  ])('is refused where a call writes the element after that: %s', (calls, writer, place) => {
    bothRefuse(
      program(`const n = same(${place}); ${calls} return n.a;`),
      'TS8099',
      `"n" would name the object that "same(${place})" gives back, which is "${place}", and ` +
        `"${writer}" writes "gx" before "n" is read: one object under two names, which is not ` +
        'supported yet (change 0142, stage 2). Read what you need from "n" before that.',
    );
  });

  it('is refused where the call swaps the element before it gives it back', () => {
    bothRefuse(
      program('const n = taken(); w1(); return n.a;'),
      'TS8099',
      '"n" would name the object that "taken()" gives back, which may be "gx[0]", and "w1" writes ' +
        '"gx" before "n" is read: one object under two names, which is not supported yet (change ' +
        '0142, stage 2). Read what you need from "n" before that.',
    );
  });

  it.each([
    ['nothing writes it', 'swap(); return n.a;', 1],
    ['a call writes the other element', 'swap(); w0(); return n.a;', 1],
    ['the list is replaced before the write', 'swap(); renew(); w1(); return n.a;', 1],
    ['a list is sorted and nothing writes it', 'pass(); swapAt(0, 1); return n.a;', 1],
  ] as const)('keeps its value where %s', (_, rest, want) => {
    agrees(`const n = same(gx[0]); ${rest}`, want);
  });
});
