// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../../testing/both-halves.js';
import { hostFace } from '../../host-face.js';

const LIB = `"use typeshade";
export namespace N {
  function q(a: f32): f32 { return a + 1.; }
  export function r(a: f32): f32 { return q(a); }
}
export namespace N {
  export class q { x: f32; constructor(x: f32) { this.x = x; } }
}
`;
const MAIN = `"use typeshade";
import { N } from './lib.shade';
export function f(a: f32): f32 { return N.r(a); }
export function g(v: N.q): f32 { return v.x; }
`;
const options = { fileName: '/x/a.shade.ts', readDocument: (): string => LIB };

describe('an imported namespace whose private member takes a fresh name', () => {
  it('keeps the place of the member in its own file', () => {
    const { result } = bothTake(MAIN, { compile: options });
    const made = result.module!.funcs.find((fn) => fn.name === 'N_lib_q')!;
    const { file, start, length } = made.span!;
    expect(file).toEndWith('lib.shade.ts');
    expect(LIB.slice(start, start + length)).toBe('function q(a: f32): f32 { return a + 1.; }');
  });

  it('shows no made name to the host', () => {
    const { view } = hostFace(MAIN, options);
    expect(view).toContain('export declare function f(a: f32): f32;');
    expect(view).toContain('export declare function g(v: { readonly x: f32 }): f32;');
    expect(view).not.toContain('N_lib_q');
  });
});
