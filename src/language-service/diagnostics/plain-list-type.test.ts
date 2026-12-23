import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';

const layout = (text: string): object => ({
  compile: { readDocument: (file: string) => (file === 'layout.ts' ? text : undefined) },
});

const shader = (...lines: string[]): string =>
  `"use typeshade";\nimport { P } from "./layout";\n${lines.join('\n')}\n`;

const PLAIN = 'export const P = { xs: [1, 2], n: 1 };';
const S = 'interface S { xs: array<u32, 2>; n: u32 }';
const H = 'function h(s: S): u32 { return s.n; }';
const CALL = 'export function f(): u32 { return h(P); }';

describe('the editor and an object of a plain file that holds a list (Rule 12.7)', () => {
  const kept = (code: number, lines: string[], plain = PLAIN): void => {
    const halves = bothHalves(shader(...lines, CALL), layout(plain));
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toHaveLength(1);
    expect(halves.editor[0]).toStartWith(`typescript ${String(code)}`);
  };

  it('is clean where the object is an argument of a plain struct', () => {
    bothTake(shader(S, H, CALL), layout(PLAIN));
    bothTake(
      shader(S, 'interface W { in: S }', 'function h(s: W): u32 { return 1; }', CALL),
      layout('export const P = { in: { xs: [1, 2], n: 1 } };'),
    );
  });

  it('keeps the error where the class of the parameter has a method', () => {
    kept(2741, [
      'class C { xs: array<u32, 2> = [0, 0]; n: u32 = 0; k(): u32 { return this.n; } }',
      'function h(s: C): u32 { return s.n; }',
    ]);
  });

  it('keeps the error where the class of the parameter has a private field', () => {
    kept(2345, [
      'class C { xs: array<u32, 2> = [0, 0]; private n: u32 = 0; }',
      'function h(s: C): u32 { return 1; }',
    ]);
  });

  it('keeps the error where an optional field of the parameter lacks a method', () => {
    kept(
      2345,
      [
        'class Q { v: u32 = 0; k(): u32 { return this.v; } }',
        'interface T { xs: array<u32, 2>; q?: Q }',
        'function h(s: T): u32 { return 1; }',
      ],
      'export const P = { xs: [1, 2], q: { v: 1 } };',
    );
  });

  it('keeps the error where the declared type of the plain file does not fit', () => {
    kept(2345, [S, H], 'export const P: { xs: number[]; n?: number } = { xs: [1, 2], n: 1 };');
  });

  it('is clean where the author writes the fields of the object', () => {
    const value = '{ xs: array<u32, 2>(P.xs[0], P.xs[1]), n: P.n }';
    const W = 'interface W { s: S }';
    const w = 'function w(v: W): u32 { return v.s.n; }';
    bothTake(shader(S, `export function f(): S { return ${value}; }`), layout(PLAIN));
    bothTake(
      shader(S, `export function f(): u32 { const c: S = ${value}; return c.n; }`),
      layout(PLAIN),
    );
    bothTake(
      shader(S, W, w, `export function f(): u32 { return w({ s: ${value} }); }`),
      layout(PLAIN),
    );
  });
});
