import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { emitModule } from '../../core/backends/wgsl.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (result: string, body: string, before = ''): string =>
  `"use typeshade";\n${before}\nexport function t(ii: i32, vi: u32, f: f32): ${result} {\n  ${body}\n}\n`;

const valuesOf = (source: string): unknown[] => {
  const { module } = bothTake(source).result;
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(-3, 7, 2.5);
  });
};

type Row = readonly [result: string, body: string, value: number, before?: string];

const hold = (rows: readonly Row[]): void => {
  for (const [result, body, value, before] of rows) {
    expect(valuesOf(program(result, body, before)), `${before ?? ''} ${body}`).toEqual(
      LEVELS.map(() => value),
    );
  }
};

const TOP = -2147483648;

describe('a use as a shift amount makes no written number a u32 (issue 1497, form 1)', () => {
  it('the programs of the issue give the value of TypeScript', () => {
    hold([
      ['f32', 'let c = 9; let x = vi << c; return f32(c << 31);', TOP],
      ['f32', 'let c = 9; let t = 5; let x = vi << c; return f32(c << 31);', TOP],
      ['f32', 'let c = 9; let t = (3000000000|0); let x = vi << c; return f32(c << 31);', TOP],
      ['f32', 'let c = 9; let t = (3000000000|0); let x = t << (c + 1); return f32(c << 31);', TOP],
    ]);
  });

  it('the amount as the only use, and as the amount of a compound shift', () => {
    hold([
      ['u32', 'let c = 9; return vi << c;', 3584],
      ['u32', 'let c = 9; return u32(70000) >> c;', 136],
      ['u32', 'let c = 9; let v = vi; v <<= c; return v;', 3584],
      ['i32', 'let c = 1; let v: i32 = ii; v >>= c; return v;', -2],
      ['f32', 'let c = 9; let v = vi; v <<= c; return f32(c << 31);', TOP],
      ['u32', 'let c = 40; return vi << c;', 1792],
    ]);
  });

  it('a conditional amount, also with a negative arm (Rule 7.4 takes it modulo 32)', () => {
    hold([
      ['i32', 'return 3 << (f > 1.0 ? -1 : 1);', TOP],
      ['i32', 'return ii << (f > 9.0 ? -1 : 1);', -6],
      ['u32', 'return vi << (f > 9.0 ? -1 : 1);', 14],
      ['u32', 'let c = 9; let d = 2; return vi << (f > 1.0 ? c : d);', 3584],
    ]);
  });

  it('beside an i32 use the number is an i32, and beside a u32 use a u32', () => {
    hold([
      ['f32', 'let c = 9; let x = vi << c; let y = c + ii; return f32(c << 31);', TOP],
      ['u32', 'let c = 9; let x = vi << c; return c + vi + x;', 3600],
    ]);
  });

  it('a constant, a module value, a list element and a counter', () => {
    const top = 'return f32(c << 31);';
    hold([
      ['f32', `const c = 9; let x = vi << c; ${top}`, TOP],
      ['f32', `let x = vi << c; ${top}`, TOP, 'const c = 9;'],
      ['f32', `let x = vi << c; ${top}`, TOP, 'let c = 9;'],
      ['f32', 'let c = [9, 1]; let x = vi << c[0]; return f32(c[0] << 31);', TOP],
      [
        'f32',
        'let r = 0.0; let n = 9; for (let c = n; c > 8; c -= 1) { let x = vi << c; r = f32(c << 31); } return r;',
        TOP,
      ],
    ]);
  });

  it('a written number on the left still takes the u32 of the amount', () => {
    hold([
      ['u32', 'let one = 1; return one << vi;', 128],
      ['u32', 'let one = 1; let m = u32(255); return m & ((one << vi) - 1);', 127],
      [
        'u32',
        'let s = u32(0); let one = 1; for (let i = u32(0); i < 4; i++) { s = s | (one << i); } return s;',
        15,
      ],
      ['u32', 'let c = 3000000000; return c << u32(1);', 1705032704],
    ]);
  });

  it('an amount that no i32 holds stays a u32 (Rule 5.1)', () => {
    hold([
      ['u32', 'let c = 3000000000; return vi << c;', 7],
      ['u32', 'let c = 4294967295; return vi >> c;', 0],
      ['u32', 'let c = 3000000000; return vi << (c + 1);', 14],
      ['u32', 'let c = [3000000000, 1]; return vi << c[0];', 7],
      ['u32', 'return vi << c;', 7, 'let c = 3000000000;'],
      ['u32', 'let c = 3000000000; let v = vi; v <<= c; return v;', 7],
    ]);
  });

  it('the edit of a refused quotient gives the value of TypeScript', () => {
    const body = 'c -= 18; return vi << (c / 2);';
    bothRefuse(
      program('u32', `let c = 9; ${body}`),
      'TS8003',
      '"c" is an i32 where another line reads it, and no operand of "c / 2" has a declared type, so the "/" does not say which division it is. Write "let c: i32 = 9" for the integer division.',
    );
    hold([['u32', `let c: i32 = 9; ${body}`, 1879048192]]);
  });

  it('arithmetic past 2^31 over an amount is right or refused, never silently wrong (form 3)', () => {
    const source = program('f32', 'let c = 5; let x = vi << c; return f32(c * 500000000);');
    const halves = bothHalves(source);
    if (halves.compiler.length > 0) expect(halves.editor).toEqual(halves.compiler);
    else expect(valuesOf(source)).toEqual(LEVELS.map(() => 2500000000));
  });

  it('the shift converts the amount to the u32 that WGSL needs', () => {
    const { module } = bothTake(program('u32', 'let c = 9; c += ii; return vi << c;')).result;
    expect(emitModule(module)).toContain('vi << u32(c)');
  });

  it('the hover of the number says i32', () => {
    const halves = bothTake(program('u32', 'let c = 9; return vi << c;'));
    expect(halves.hover('c = 9')).toContain('i32');
    expect(halves.hover('c;')).toContain('i32');
  });
});
