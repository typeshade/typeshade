// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 5.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { TS_CODES } from './codes.js';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { LEVELS, expectValue, formEntry, takeForm, wgslAt } from '../../testing/direct-form.js';

const T = TS_CODES.TYPE_MISMATCH;
const M = TS_CODES.MODULE_VAR;

const KINDS = [
  ['const K', 'K'],
  ['let V', 'V'],
] as const;

const entry = (declare: string, read: string, type: string, init: string, pre = ''): string =>
  formEntry(`f32(${read})`, '', `${pre}${declare}: ${type} = ${init};`);

describe('a module constant and a module variable that fold (change 0168, P5, A1.7)', () => {
  it('folds an integer form to the value of its function-scope twin', () => {
    const cases: [string, string, number][] = [
      ['i32', '1 << 40', 256],
      ['u32', 'u32(3) >> 32', 3],
      ['i32', '1 << -1', -2147483648],
      ['i32', 'i32(7) / 0', 7],
      ['i32', 'i32(7) % 0', 0],
      ['u32', 'u32(7) / 0', 7],
      ['u32', 'u32(7) % 0', 0],
    ];
    for (const [type, init, want] of cases) {
      for (const [declare, read] of KINDS) {
        const halves = takeForm(`f32(${read})`, '', `${declare}: ${type} = ${init};`);
        expect(expectValue(halves, 1), `${declare} ${init}`).toBe(want);
      }
    }
  });

  it('writes the folded value of a module constant at every level', () => {
    const cases: [string, string, string][] = [
      ['i32', '1 << 40', 'const K: i32 = 256;'],
      ['u32', 'u32(3) >> 32', 'const K: u32 = 3u;'],
      ['i32', '1 << -1', 'const K: i32 = -2147483648;'],
      ['i32', 'i32(7) / 0', 'const K: i32 = 7;'],
      ['i32', 'i32(7) % 0', 'const K: i32 = 0;'],
    ];
    for (const [type, init, wgsl] of cases) {
      const halves = takeForm('f32(K)', '', `const K: ${type} = ${init};`);
      for (const level of LEVELS) expect(wgslAt(halves, level), init).toContain(wgsl);
    }
  });

  it('takes a typed integer constant over a zero, and a float crossed clamp', () => {
    const typed = takeForm('f32(K)', '', 'const A: i32 = 7;\nconst K: i32 = A / 0;');
    expect(expectValue(typed, 1)).toBe(7);
    for (const [declare, read] of KINDS) {
      const halves = takeForm(read, '', `${declare}: f32 = clamp(f32(0.5), 2., 1.);`);
      expect(expectValue(halves, 1)).toBe(1);
      for (const level of LEVELS)
        expect(wgslAt(halves, level)).toContain('min(max(0.5, 2.0), 1.0)');
      const written = takeForm(read, '', `${declare}: f32 = clamp(0.5, 2., 1.);`);
      expect(expectValue(written, 1)).toBe(1);
      for (const level of LEVELS) expect(wgslAt(written, level)).not.toContain('min(max(');
    }
  });
});

describe('a module constant and a module variable with a shift amount past u32 (change 0168, P2b, D-b)', () => {
  it('folds the amount to amount & 31, as the function-scope twin does', () => {
    const cases: [string, string, number, string][] = [
      ['i32', '1 << ((1<<30)*4)', 1, 'const K: i32 = 1;'],
      ['i32', '1 << (-(1<<30)*4 - 1)', -2147483648, 'const K: i32 = -2147483648;'],
      ['u32', 'u32(3) >> ((1<<30)*4)', 3, 'const K: u32 = 3u;'],
      ['i32', '1 << -4294967296', 1, 'const K: i32 = 1;'],
    ];
    for (const [type, init, want, wgsl] of cases) {
      for (const [declare, read] of KINDS) {
        const halves = takeForm(`f32(${read})`, '', `${declare}: ${type} = ${init};`);
        expect(expectValue(halves, 1), `${declare} ${init}`).toBe(want);
      }
      const halves = takeForm('f32(K)', '', `const K: ${type} = ${init};`);
      for (const level of LEVELS) expect(wgslAt(halves, level), init).toContain(wgsl);
    }
  });
});

describe('a module constant and a module variable that the lift takes (change 0169, P1, P2)', () => {
  const shape = (halves: ReturnType<typeof takeForm>, declare: string): void => {
    const wgsl = wgslAt(halves, 'O0');
    if (declare === 'const K') expect(wgsl).toContain('let _k_K = ');
    else expect(wgsl).toContain('var<private> V: f32;');
  };

  it('takes a float form, with the value of its function-scope twin, in both halves', () => {
    const cases: [string, number][] = [
      ['1. / 0.', Infinity],
      ['1. % 0.', NaN],
      ['exp(100.)', Math.exp(100)],
      ['10. ** 40.', 1e40],
      ['3e38 * 10.', 3e39],
      ['3e38 + 3e38', 6e38],
      ['1e30 * 1e30', 1e30 * 1e30],
      ['1. / 0', Infinity],
      ['sqrt(-1.)', NaN],
      ['acos(1.5)', NaN],
      ['mix(0., 3e38, 3.)', 9.000000000000001e38],
    ];
    for (const [init, want] of cases) {
      for (const [declare, read] of KINDS) {
        const halves = takeForm(`f32(${read})`, '', `${declare}: f32 = ${init};`);
        shape(halves, declare);
        expect(expectValue(halves, 1), `${declare} ${init}`).toBe(want);
      }
    }
  });

  it('takes a division by a constant that reads a zero constant', () => {
    for (const [declare, read] of KINDS) {
      const halves = takeForm(read, '', `const Z: f32 = 0.;\n${declare}: f32 = 1. / Z;`);
      shape(halves, declare);
      expect(expectValue(halves, 1)).toBe(Infinity);
    }
  });

  it('leaves 1e40 refused, with the sentence it had', () => {
    for (const [declare, read] of KINDS) {
      bothRefuse(
        entry(declare, read, 'f32', '1e40'),
        T,
        '1e+40 is outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.',
      );
    }
  });
});

describe('a kindless quotient and a kindless crossed clamp at module scope', () => {
  it('are refused as their neighbours are', () => {
    const constant = (init: string) => bothHalves(entry('const K', 'K', 'i32', init)).compiler;
    const variable = (init: string) => bothHalves(entry('let V', 'V', 'i32', init)).compiler;
    expect(constant('7 / 0')).toEqual([
      'typeshade TS8003: Module const "K" is declared i32 but its value is f32.',
    ]);
    expect(constant('7 / 0')).toEqual(constant('vec2(1., 2.).x'));
    expect(constant('7 % 0')).toEqual(constant('7 / 0'));
    expect(constant('clamp(5, 2, 1)')).toEqual(constant('clamp(5, 1, 2)'));
    expect(constant('clamp(5, 2, 1)')).toEqual([
      'typeshade TS8003: Module const "K" is i32, but its initializer is f32. Cast it, e.g. i32(...), or change the annotation.',
    ]);
    const declared = 'typeshade TS8033: "V" is declared i32 but its initializer is f32.';
    for (const init of ['7 / 0', '7 % 0', 'clamp(5, 2, 1)']) {
      expect(variable(init), init).toEqual([declared]);
      expect(variable(init)).toEqual(variable('7 / 2'));
    }
    bothRefuse(entry('let V', 'V', 'i32', '7 / 0'), M, declared.slice('typeshade TS8033: '.length));
  });
});
