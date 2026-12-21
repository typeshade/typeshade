import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const USE = '"use typeshade";\n';
const ENTRY = `
@compute export function main(id: builtin<"global_invocation_id">) {
  const h = probe(id.x > 0);
}`;

function take(source: string): ReturnType<typeof bothTake> {
  return bothTake(`${USE}${source}`);
}

function wgslOf(source: string): string {
  return take(source).result.wgsl!;
}

describe('an integer-written literal in select or ?: takes the position’s integer type (Rule 5.1)', () => {
  it('a field of an object literal', () => {
    const halves = take(`
class Hit { t: f32; kind: i32; }
export function probe(c: bool): Hit { return { t: 0, kind: select(2, 1, c) }; }`);
    expect(halves.result.wgsl).toContain('kind: i32');
    expect(halves.result.wgsl).toContain('select(2, 1, c)');
    expect(halves.hover('kind: select')).toContain('i32');
    expect(halves.result.eval('probe', [true])).toEqual({ t: 0, kind: 1 });
    expect(halves.result.eval('probe', [false])).toEqual({ t: 0, kind: 2 });
  });

  it('the reproduction with a compute entry that calls it', () => {
    take(`
class Hit { t: f32; kind: i32; }
export function probe(c: bool): Hit { return { t: 0, kind: select(2, 1, c) }; }${ENTRY}`);
  });

  it('a return of an i32 function', () => {
    const halves = take('export function f(c: bool): i32 { return select(2, 1, c); }');
    expect(halves.result.wgsl).toContain('select(2, 1, c)');
    expect(halves.result.eval('f', [true])).toBe(1);
    expect(halves.result.eval('f', [false])).toBe(2);
  });

  it('a return of a u32 function', () => {
    const halves = take('export function f(c: bool): u32 { return select(2, 1, c); }');
    expect(halves.result.wgsl).toContain('select(2u, 1u, c)');
    expect(halves.result.eval('f', [false])).toBe(2);
  });

  it('an argument of a u32 parameter', () => {
    const halves = take(`
function g(n: u32): u32 { return n + 1; }
export function f(c: bool): u32 { return g(select(2, 1, c)); }`);
    expect(halves.result.wgsl).toContain('g(select(2u, 1u, c))');
    expect(halves.result.eval('f', [true])).toBe(2);
    expect(halves.result.eval('f', [false])).toBe(3);
  });

  it('an assignment to a u32 local', () => {
    const halves = take(`
export function f(c: bool): u32 {
  let x: u32 = 0;
  x = select(2, 1, c);
  return x;
}`);
    expect(halves.result.wgsl).toContain('select(2u, 1u, c)');
    expect(halves.result.eval('f', [false])).toBe(2);
  });

  it('a declaration with a stated u32 type', () => {
    const halves = take(`
export function f(c: bool): u32 {
  const x: u32 = select(2, 1, c);
  return x;
}`);
    expect(halves.result.wgsl).toContain('select(2u, 1u, c)');
  });

  it('a nested select', () => {
    const halves = take(`
export function f(c: bool, d: bool): i32 { return select(select(4, 3, d), 1, c); }`);
    expect(halves.result.wgsl).toContain('select(select(4, 3, d), 1, c)');
    expect(halves.result.eval('f', [false, true])).toBe(3);
    expect(halves.result.eval('f', [false, false])).toBe(4);
  });

  it('a select inside a ?:', () => {
    const halves = take(`
export function f(c: bool, d: bool): i32 { return c ? select(4, 3, d) : 7; }`);
    expect(halves.result.eval('f', [true, true])).toBe(3);
    expect(halves.result.eval('f', [false, true])).toBe(7);
  });

  it('a ?: inside a select', () => {
    const halves = take(`
export function f(c: bool, d: bool): i32 { return select(d ? 4 : 5, 1, c); }`);
    expect(halves.result.eval('f', [false, true])).toBe(4);
    expect(halves.result.eval('f', [false, false])).toBe(5);
  });

  it('?: in the same positions', () => {
    const halves = take(`
class Hit { t: f32; kind: i32; }
function g(n: u32): u32 { return n + 1; }
export function probe(c: bool): Hit { return { t: 0, kind: c ? 1 : 2 }; }
export function r(c: bool): i32 { return c ? 1 : 2; }
export function a(c: bool): u32 { return g(c ? 1 : 2); }
export function s(c: bool): u32 {
  let x: u32 = 0;
  x = c ? 1 : 2;
  return x;
}${ENTRY}`);
    expect(halves.result.eval('probe', [false])).toEqual({ t: 0, kind: 2 });
    expect(halves.result.eval('r', [true])).toBe(1);
    expect(halves.result.eval('a', [false])).toBe(3);
    expect(halves.result.eval('s', [false])).toBe(2);
  });
});

describe('the refusals that stay', () => {
  it('a fractional arm does not fit an i32 field (Rule 5.1)', () => {
    const halves = bothRefuse(
      `${USE}export function f(c: bool): i32 { return select(2.5, 1, c); }`,
      'TS8003',
      'Function "f" return type mismatch: declared i32, got f32.',
    );
    expect(halves.compiler).toHaveLength(1);
  });

  it('a negative arm does not fit a u32 (Rule 5.4)', () => {
    const halves = bothRefuse(
      `${USE}export function f(c: bool): u32 { return select(-1, 1, c); }`,
      'TS8003',
      'The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).',
    );
    expect(halves.compiler).toHaveLength(1);
  });

  it('the same two arms in ?: keep their refusals', () => {
    bothRefuse(
      `${USE}export function f(c: bool): u32 { return c ? -1 : 1; }`,
      'TS8003',
      'The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).',
    );
  });

  it('an arm of f32 type is not turned into an integer', () => {
    expect(wgslOf('export function f(c: bool, x: f32): f32 { return select(2, x, c); }')).toContain(
      'select(2.0, x, c)',
    );
  });
});
