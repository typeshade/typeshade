// Verifies: Rule 5.1, Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const counter = (start: string, bound = 'n: u32'): string =>
  `"use typeshade";
export function t(${bound}, x: f32): f32 {
  let s = 0.0;
  for (let i = ${start}; i < n; i++) { s += x; }
  return s;
}`;

const FLOAT_AGAINST_U32 =
  'Type mismatch: cannot compare f32 and u32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';

describe('a for counter read against a u32 bound', () => {
  it('refuses a counter written 1.5 as an f32 against a u32', () => {
    bothRefuse(counter('1.5'), 'TS8003', FLOAT_AGAINST_U32);
  });

  it('refuses a counter written 1.0 or 1e1 as an f32 against a u32', () => {
    for (const start of ['1.0', '1e1']) {
      bothRefuse(counter(start), 'TS8003', FLOAT_AGAINST_U32);
    }
  });

  it('keeps an integer-written counter a u32 and a float-written one an f32 beside an f32 bound', () => {
    expect(bothTake(counter('1')).result.wgsl).toContain('var i: u32 = 1u');
    expect(bothTake(counter('1.0', 'n: f32')).result.wgsl).toContain('var i: f32 = 1.0');
  });
});

describe('a for counter compared twice in the header', () => {
  const header = (cond: string): string =>
    `"use typeshade";
declare const xs: storage<array<f32>>;
const SKIP = 5;
export function t(n: u32, m: i32, x: f32): f32 {
  let s = 0.0;
  for (let i = 0; ${cond}; i++) { s += x; }
  return s;
}`;

  it('takes the type of the u32 bound, whichever comparison comes first', () => {
    const skips = ['i != 5', '5 != i', 'i !== 5', '(i != 5)', 'i != SKIP', 'i < 5', '!(i == 5)'];
    for (const skip of skips) {
      for (const cond of [`${skip} && i < n`, `i < n && ${skip}`]) {
        expect(bothTake(header(cond)).result.wgsl).toContain('i: u32 = 0u');
      }
    }
    expect(bothTake(header('i != 5 && i < xs.length')).result.wgsl).toContain('i: u32 = 0u');
  });

  it('keeps the counter of a header with no u32 bound', () => {
    expect(bothTake(header('i != 5 && i < m')).result.wgsl).toContain('i: i32 = 0');
    expect(bothTake(header('i < 9 && i != 5')).result.wgsl).toContain('i: f32 = 0.0');
  });
});

const loopOver = (start: string, bound: string, body: string): string =>
  `"use typeshade";
declare const xs: storage<array<f32>>;
export function t(n: u32, m: i32, x: f32): f32 {
  let s = 0.0;
  for (let i = ${start}; i < ${bound}; i++) { ${body} }
  return s;
}`;

describe('a for counter written as a float is an f32 (Rule 7.5, OD-13)', () => {
  it('keeps the start 1.0 and an f32 counter beside a constant integer bound', () => {
    const halves = bothTake(loopOver('1.0', '10', 's += x;'));
    expect(halves.result.wgsl).toContain('for (var i: f32 = 1.0; (i < 10.0);');
    expect(halves.hover('i = 1.0')).toContain('let i: f32');
  });

  it('runs a float counter as TypeScript runs it', () => {
    const { result } = bothTake(loopOver('0.5', '3', 's += i;'));
    expect(result.eval('t', [0, 0, 0])).toBe(0.5 + 1.5 + 2.5);
  });

  it('keeps an integer-written counter an i32 beside a constant integer bound', () => {
    expect(bothTake(loopOver('1', '10', 's += x;')).result.wgsl).toContain('var i: i32 = 1;');
  });

  it('refuses each integer use of the float counter with a sentence of its own', () => {
    bothRefuse(loopOver('1.0', '10', 's += xs[i];'), 'TS8003', 'Index must be i32 or u32.');
    bothRefuse(
      loopOver('1.0', '10', 's += f32(i & 3);'),
      'TS8003',
      'Bitwise "&" needs i32 or u32 operands, got f32. Convert first, e.g. u32(a) & u32(b), or reinterpret the bits with bitcast<u32>(a).',
    );
    bothRefuse(
      loopOver('1.0', '10', 's += f32(i + n);'),
      'TS8003',
      'Type mismatch: cannot + f32 and u32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
    bothRefuse(
      loopOver('1.0', 'm', 's += x;'),
      'TS8003',
      'Type mismatch: cannot compare f32 and i32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });

  it('takes an explicit conversion of the float counter', () => {
    bothTake(loopOver('1.0', '10', 's += f32(u32(i));'));
  });
});

const sumOf = (header: string): string => `"use typeshade";
export function t(): f32 {
  let s = 0.0;
  for (${header}) { s += i; }
  return s;
}`;

describe('a for counter written as a float, in each header shape (Rule 7.5, OD-13)', () => {
  it.each([
    ['+1.0', 'let i = +1.0; i < 3; i++', 'var i: f32 = 1.0', 3],
    ['(1.0) under a plus', 'let i = +(1.0); i < 3; i++', 'var i: f32 = 1.0', 3],
    ['<=', 'let i = 1.0; i <= 3; i++', 'var i: f32 = 1.0', 6],
    ['a decrement', 'let i = 3.0; i > 0; i--', 'var i: f32 = 3.0', 6],
    ['a step of 2', 'let i = 0.0; i < 5; i += 2', 'var i: f32 = 0.0', 6],
  ])('reads %s as an f32 counter in both halves', (_label, header, wgsl, value) => {
    const { result } = bothTake(sumOf(header));
    expect(result.wgsl).toContain(wgsl);
    expect(result.eval('t', [])).toBe(value);
  });

  it('emits the same f32 counter in GLSL', () => {
    const { result } = bothTake(sumOf('let i = 1.0; i < 3; i++'));
    expect(result.glsl?.fragment).toContain('for (float i = 1.0; (i < 3.0); i = (i + 1.0)) {');
  });

  it('keeps an integer-written start under a plus an integer', () => {
    expect(bothTake(loopOver('+1', '10', 's += x;')).result.wgsl).toContain('var i: i32 = 1;');
  });

  it('runs a kernel loop with a float counter on the CPU, and says so in both halves', () => {
    const kernel = (header: string): string => `"use typeshade";
export function twice(xs: array<f32>, out: array<f32>) {
  for (${header}) { out[u32(i)] = xs[u32(i)] * 2.0; }
}`;
    const open = bothHalves(kernel('let i = 0.; i < 64; i++'));
    const warning = open.result.diagnostics.filter((d) => d.code === 'TS8070');
    expect(warning).toHaveLength(1);
    expect(warning[0]).toMatchObject({ category: 'warning' });
    expect(open.editor).toContain(`typeshade TS8070: ${warning[0]!.message}`);
    const counted = bothHalves(kernel('let i = 0; i < 64; i++'));
    expect(counted.result.diagnostics).toEqual([]);
    expect(counted.editor).toEqual([]);
  });
});
