import { describe, expect, it } from 'bun:test';
import { f32T, i32T, type Expr, type SourceSpan, type Stmt } from '../../../ir/index.js';
import { tryUnroll } from './copies.js';
import type { FnWrites } from '../../effects.js';
import { NO_HOST_CALLERS } from '../../host-calls.js';
import type { ForStmt } from './trip-count.js';

const NO_CALLS: FnWrites = Object.assign(new Map(), { hostCallers: NO_HOST_CALLERS });

const span = (start: number): SourceSpan => ({
  file: 'a.shade.ts',
  start,
  length: 3,
  line: 1,
  character: start,
  endLine: 1,
  endCharacter: start + 3,
});
const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const counter = (name: string): Expr => ({ op: 'varref', type: i32T, name });

const loopOver = (body: Stmt[]): ForStmt => ({
  s: 'for',
  init: { s: 'var', name: 'i', type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
  cond: {
    op: 'compare',
    type: i32T,
    cop: '<',
    a: counter('i'),
    b: { op: 'lit', type: i32T, value: 2 },
  },
  update: {
    s: 'assignOp',
    target: counter('i'),
    bop: '+',
    expr: { op: 'lit', type: i32T, value: 1 },
  },
  body,
});

describe('tryUnroll copies a local declaration with its span', () => {
  const body: Stmt[] = [
    { s: 'let', name: 't', expr: lit(1), span: span(10) },
    { s: 'var', name: 'v', type: f32T, init: lit(2), span: span(20) },
    { s: 'var', name: 'w', type: f32T, span: span(30) },
  ];
  const copies = tryUnroll(loopOver(body), { n: 0 }, NO_CALLS)!;

  it('unrolls the loop into two renamed copies', () => {
    expect(copies.map((s) => ('name' in s ? s.name : ''))).toEqual([
      '_u0_t',
      '_u0_v',
      '_u0_w',
      '_u1_t',
      '_u1_v',
      '_u1_w',
    ]);
  });

  it('keeps the span of every let and var in every copy', () => {
    expect(copies.map((s) => (s.s === 'let' || s.s === 'var' ? s.span : undefined))).toEqual([
      span(10),
      span(20),
      span(30),
      span(10),
      span(20),
      span(30),
    ]);
  });

  it('keeps the init of a var that has one and none on a var that has none', () => {
    expect(copies.map((s) => (s.s === 'var' ? 'init' in s : undefined))).toEqual([
      undefined,
      true,
      false,
      undefined,
      true,
      false,
    ]);
  });
});

describe('tryUnroll gives each local of a copy its own name', () => {
  it('keeps `t`, `_t`, `__t` and `_` apart and free of a double underscore', () => {
    const body: Stmt[] = ['t', '_t', '__t', '_'].map((name) => ({
      s: 'let',
      name,
      expr: lit(1),
    }));
    const names = tryUnroll(loopOver(body), { n: 0 }, NO_CALLS)!.map((s) =>
      'name' in s ? s.name : '',
    );
    expect(names.slice(0, 4)).toEqual(['_u0_t', '_u0_t_1', '_u0_t_2', '_u0_v']);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).not.toContain('__');
  });
});

describe('tryUnroll avoids the reserved names', () => {
  const lets = (reserved: Set<string>, names: string[]): string[] =>
    tryUnroll(
      loopOver(names.map((name): Stmt => ({ s: 'let', name, expr: lit(1) }))),
      { n: 0 },
      NO_CALLS,
      undefined,
      undefined,
      undefined,
      reserved,
    )!.map((s) => ('name' in s ? s.name : ''));

  it('skips a suffix that a parameter or a module name uses', () => {
    const names = lets(new Set(['_u0_t', '_u1_t']), ['t']);
    expect(names).toEqual(['_u2_t', '_u3_t']);
  });

  it('keeps `t_` and `_t_` apart without a double underscore', () => {
    const names = lets(new Set(), ['t_', '_t_']);
    expect(names.slice(0, 2)).toEqual(['_u0_t', '_u0_t_1']);
  });
});
