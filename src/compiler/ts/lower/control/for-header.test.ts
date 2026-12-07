import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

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
