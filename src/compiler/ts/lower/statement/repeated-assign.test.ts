import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compileModule } from '../../../../core/oracle.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import { f32T, u32T, type ShaderType } from '../../../../core/ir/types.js';
import { LoweringScope } from '../../context.js';
import { repeatedAssign } from './repeated-assign.js';
import { MAX_ELEMENTS_OUTSIDE_STORAGE } from '../../array-limits/limits.js';

const KERNEL = `@compute([1]) export function k(): void`;

const zeroField = (n: number): string => `"use typeshade";
interface C { a: array<f32, ${n}>; }
declare const s: storage<C, "read_write">;
${KERNEL} { s.a = array<f32, ${n}>(); }
`;

const fillStorage = (n: number, value: string): string => `"use typeshade";
interface C { a: array<f32, ${n}>; }
declare const s: storage<C, "read_write">;
${KERNEL} { s.a = new Array(${n}).fill(${value}); }
`;

const rowsOfThree = (rows: number): string => `"use typeshade";
interface C { a: array<array<f32, 3>, ${rows}>; }
declare const s: storage<C, "read_write">;
${KERNEL} { s.a = new Array(${rows}).fill(new Array(3).fill(2.)); }
`;

const lengthFree = (text: string, n: number): string => text.replaceAll(String(n), 'N');

const run = (source: string, binding: string, initial: unknown): unknown => {
  const { result } = bothTake(source);
  const device = compileModule(result.module, { precision: 'f32' });
  device.setBinding(binding, initial as number[]);
  device.dispatch('k', [1, 1, 1]);
  return initial;
};

describe('a repeated element assigned to a place is a loop past the limit of a list outside storage', () => {
  it.each([MAX_ELEMENTS_OUTSIDE_STORAGE + 1, 1_000_000, 10_000_000])(
    'the zero value of %i elements has the same emit whatever the length',
    (n) => {
      const small = lengthFree(bothTake(zeroField(n)).result.wgsl!, n);
      const other = lengthFree(bothTake(zeroField(70000)).result.wgsl!, 70000);
      expect(small).toBe(other);
      expect(small).toContain('for (var _rep: u32 = 0u; (_rep < N');
      expect(small.length).toBeLessThan(500);
    },
  );

  it('keeps the element list at the limit', () => {
    const { wgsl } = bothTake(zeroField(MAX_ELEMENTS_OUTSIDE_STORAGE)).result;
    expect(wgsl).toContain('array<f32, 65535>(0.0, 0.0, 0.0,');
    expect(wgsl).not.toContain('_rep');
  });

  it('writes zeros over the old values', () => {
    const n = MAX_ELEMENTS_OUTSIDE_STORAGE + 5;
    const got = run(zeroField(n), 's', { a: new Array<number>(n).fill(7) }) as { a: number[] };
    expect(got.a).toHaveLength(n);
    expect(got.a.every((x) => x === 0)).toBe(true);
  });

  it('writes a non-zero fill value to every element', () => {
    const n = 70000;
    const got = run(fillStorage(n, '1.'), 's', { a: new Array<number>(n).fill(0) }) as {
      a: number[];
    };
    expect(got.a).toHaveLength(n);
    expect(got.a.every((x) => x === 1)).toBe(true);
  });

  it('writes rows of a repeated row', () => {
    const rows = 70000;
    const got = run(rowsOfThree(rows), 's', {
      a: Array.from({ length: rows }, () => [0, 0, 0]),
    }) as { a: number[][] };
    expect(got.a).toHaveLength(rows);
    expect(got.a.every((r) => r.length === 3 && r.every((x) => x === 2))).toBe(true);
  });

  it('a list that is not one repeated element is written as a list', () => {
    const { wgsl } = bothTake(`"use typeshade";
interface C { a: array<f32, 3>; }
declare const s: storage<C, "read_write">;
${KERNEL} { s.a = [1., 2., 3.]; }
`).result;
    expect(wgsl).toContain('s.a = array<f32, 3>(1.0, 2.0, 3.0);');
  });

  const TS8002 =
    'array<f32, 70000> has 70000 elements, and a list outside storage holds at most 65535: ' +
    'larger lists are not supported yet outside storage<…>.';
  const fillWith = (element: string): string => `"use typeshade";
interface C { a: array<f32, 70000>; b: f32; }
declare const s: storage<C, "read_write">;
declare const t: storage<C, "read_write">;
function g(): f32 { return 1.; }
${KERNEL} { s.a = new Array(70000).fill(${element}); }
`;

  it.each(['s.a[5] + 1.', 't.b + 1.', 'g()', 's.b'])(
    'both halves refuse a large fill that reads a place or calls a function: %s',
    (element) => {
      bothRefuse(fillWith(element), 'TS8002', TS8002);
    },
  );

  it('a large fill of a local that holds a read of a place writes that value', () => {
    const source = `"use typeshade";
interface C { a: array<f32, 70000>; b: f32; }
declare const s: storage<C, "read_write">;
${KERNEL} { const v = s.b; s.a = new Array(70000).fill(v + 1.); }
`;
    expect(bothTake(source).result.wgsl).toContain('_rep');
    const got = run(source, 's', { a: new Array<number>(70000).fill(0), b: 3 }) as {
      a: number[];
    };
    expect(got.a.every((x) => x === 4)).toBe(true);
  });

  describe('repeatedAssign on a hand-built value', () => {
    const count = MAX_ELEMENTS_OUTSIDE_STORAGE + 1;
    const list: ShaderType = { kind: 'array', elem: f32T, size: count };
    const target: Expr = { op: 'varref', type: list, name: 's' };
    const repeating = (element: Expr): Expr => ({
      op: 'construct',
      type: list,
      args: Array.from({ length: count }, () => element),
    });
    const read: Expr = {
      op: 'index',
      type: f32T,
      base: target,
      idx: { op: 'lit', type: u32T, value: 0 },
    };
    const scope = (): LoweringScope => new LoweringScope();

    it('keeps the list when the element reads the target', () => {
      expect(repeatedAssign(target, repeating(read), scope())).toBeUndefined();
    });

    it('keeps the list when the element calls a function', () => {
      const call: Expr = { op: 'call', type: f32T, fn: 'g', args: [] };
      expect(repeatedAssign(target, repeating(call), scope())).toBeUndefined();
    });

    it('keeps the list when the element reads a binding or a module variable', () => {
      const binding: Expr = { op: 'varref', type: f32T, name: 't' };
      expect(repeatedAssign(target, repeating(binding), scope())).toBeUndefined();
    });

    it('writes a loop for a literal element', () => {
      const literal: Expr = { op: 'lit', type: f32T, value: 0 };
      expect(repeatedAssign(target, repeating(literal), scope())?.s).toBe('for');
    });

    it('writes a loop for a local element', () => {
      const lexical = scope();
      const name = lexical.defineTemp('_v', f32T);
      const local: Expr = { op: 'varref', type: f32T, name };
      expect(repeatedAssign(target, repeating(local), lexical)?.s).toBe('for');
    });
  });
});
