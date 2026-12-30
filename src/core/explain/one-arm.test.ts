import { describe, expect, it } from 'bun:test';
import { costIn, explained, said } from '../../testing/explained.js';
import type { OperationCount, Operations } from './operations.js';
import { CALLS_ITSELF } from './runs.js';
import { NOT_COUNTED } from './turns.js';

const fragment = (body: string, before = ''): string => `"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
${before}
@fragment
export function fs(): vec4 {
  let a = u.k;
${body}
  return vec4(a);
}
`;

const count = (c: OperationCount): string =>
  `${String(said(c))}${c.countedOnce.length > 0 ? '+' : ''}`;

const both = (o: Operations): string => `${count(o.mathCalls)}/${count(o.arithmetic)}`;

const written = (body: string, before?: string): string =>
  both(explained(fragment(body, before)).entries[0]!.writtenOperations);

const targets = (body: string, before?: string) => {
  const cost = explained(fragment(body, before));
  const wgsl = costIn(cost, 'wgsl');
  const glsl = costIn(cost, 'glsl');
  return {
    written: both(cost.entries[0]!.writtenOperations),
    wgsl: both(wgsl.operations),
    glsl: both(glsl.operations),
    linesInWgsl: wgsl.bothArmsOf.map((s) => s.line + 1),
    linesInGlsl: glsl.bothArmsOf.map((s) => s.line + 1),
  };
};

const SHAPES = `class Disc { r: f32 = 1.; area(x: f32): f32 { return sin(x) * this.r * x; } }
class Ring extends Disc { w: f32 = 1.; area(x: f32): f32 { return exp(exp(x)); } }
type N = f32 | i32;
function next(v: N): N { return abs(v) + 1; }`;

describe('one arm of a branch (rule 1)', () => {
  it('counts the larger of if and else, of the cases and of the sides of ?:', () => {
    expect(written('  if (a > 1.) { a = sin(a); } else { a = cos(cos(a)); }')).toBe('2/1');
    expect(written('  if (a > 1.) { a = sin(a); }')).toBe('1/1');
    expect(
      written(
        '  switch (u.n) { case 1: a = sin(a); break; case 2: case 3: a = cos(cos(a)); break; default: a = a * 2.; }',
      ),
    ).toBe('2/1');
    expect(written('  a = a > 1. ? sin(a) : cos(cos(a));')).toBe('2/1');
  });

  it('counts what follows a return, a break and a continue as the other arm', () => {
    expect(written('  if (a > 1.) { return vec4(sin(a)); }\n  a = exp(exp(a));')).toBe('2/1');
    expect(written('  if (a > 1.) { return vec4(exp(exp(a))); }\n  a = sin(a);')).toBe('2/1');
    expect(
      written('  for (let i = 0; i < 10; i++) { if (a > 1.) { continue; } a = sin(a); }'),
    ).toBe('10/31');
    expect(
      written(
        '  for (let i = 0; i < 10; i++) { if (a > 1.) { a = exp(exp(a)); continue; } a = sin(a); }',
      ),
    ).toBe('20/31');
  });

  it('counts the right side of ?? only where the left side is absent', () => {
    const opt = 'function opt(x: f32, k?: f32): f32 { return x + (k ?? cos(x) * 2.); }';
    expect(written('  a = opt(a);', opt)).toBe('1/2');
    const set = 'function set(x: f32, k?: f32): f32 { k ??= cos(x) * 2.; return x + k; }';
    expect(written('  a = set(a);', set)).toBe('1/3');
  });

  it('counts the largest arm of a dispatch that the compiler writes', () => {
    const call = '  let s: Disc = new Disc(); if (a > 1.) { s = new Ring(); }\n  a = s.area(a);';
    expect(written(call, SHAPES)).toBe('2/3');
    expect(written('  const n: N = a; a = f32(next(n));', SHAPES)).toBe('1/1');
  });

  it('counts the code after a discard, and one arm of the discard', () => {
    expect(written('  if (a > 1.) { discard; }\n  a = sin(a);')).toBe('1/1');
    expect(written('  if (a > 1.) { discard; } else { a = cos(a); }\n  a = sin(a);')).toBe('2/1');
  });
});

describe('the path of each number (rule 2)', () => {
  it('takes the math calls and the arithmetic from two arms', () => {
    expect(written('  a = a > 1. ? sin(a) : a * a * a;')).toBe('1/3');
  });

  it('takes the runs of a function and the turns of a loop from the arm with the most', () => {
    const cost = costIn(
      explained(
        fragment(
          `  if (a > 1.) { a = one(a); a = two(a); return vec4(a); }
  a = two(a) + two(a);`,
          `function one(x: f32): f32 { return x; }
function two(x: f32): f32 { let s = x; for (let i = 0; i < 9; i++) { s += sin(s); } return s; }`,
        ),
      ),
      'wgsl',
    );
    const runs = cost.functions.map((f) => [f.decl.name, said(f.atMostInOneRun)]);
    expect(Object.fromEntries(runs)).toEqual({ fs: 1, one: 1, two: 2 });
    expect(cost.loops.map((l) => [said(l.turns), said(l.atMostInOneRun)])).toEqual([[9, 18]]);
  });

  it('keeps the runs unknown when one arm is unknown (rule 11)', () => {
    const cost = costIn(
      explained(
        fragment(
          '  if (a > 1.) { for (let i = 0; i < u.n; i++) { a = one(a); } } else { a = one(a); }',
          'function one(x: f32): f32 { return sin(x); }',
        ),
      ),
      'wgsl',
    );
    const one = cost.functions.find((f) => f.decl.name === 'one')!;
    expect(said(one.atMostInOneRun)).toBe(`8: ${NOT_COUNTED}`);
  });
});

describe('two operands and two branches (rules 3 and 4)', () => {
  it('counts both sides of && and of ||', () => {
    expect(written('  const hit = a > 1. && sin(a) > 2.; a = f32(hit);')).toBe('1/3');
    expect(written('  if (a > 1. || sin(a) > 2.) { a = 1.; }')).toBe('1/3');
  });

  it('counts both of two branches whose conditions exclude each other', () => {
    expect(written('  if (u.n > 7) { a = sin(a); }\n  if (u.n <= 7) { a = cos(cos(a)); }')).toBe(
      '3/2',
    );
  });
});

describe('what a target computes (rules 5 and 6)', () => {
  it('counts both values of select() that the author wrote, also in a method', () => {
    expect(written('  a = select(sin(a), cos(cos(a)), a > 1.);')).toBe('3/1');
    const pick =
      'class C { v: f32 = 1.; pick(c: bool): f32 { return select(sin(this.v), cos(this.v), c); } }';
    expect(written('  const c = new C(); a = c.pick(a > 1.);', pick)).toBe('2/1');
  });

  it('counts both values of select in WGSL, and one arm of ?: in GLSL', () => {
    expect(
      targets('  const n = u.n > 1 ? abs(u.n + 3) : abs(abs(u.n * 2));\n  a = f32(n);'),
    ).toEqual({
      written: '2/2',
      wgsl: '3/3',
      glsl: '2/2',
      linesInWgsl: [8],
      linesInGlsl: [],
    });
  });

  it('counts both values of mix with a bvec in GLSL', () => {
    expect(
      targets(
        '  let v = vec4(a); if (a > 1.) { v = v * sin(a); } else { v = v * cos(a); }\n  a = v.x;',
      ),
    ).toEqual({ written: '1/2', wgsl: '2/3', glsl: '2/3', linesInWgsl: [8], linesInGlsl: [8] });
  });

  it('names no line where the two arms hold no operation, or where the author wrote select()', () => {
    const none = targets('  const b = a > 1. ? a : 2.;\n  a = select(sin(a), cos(a), b > 1.);');
    expect([none.linesInWgsl, none.linesInGlsl]).toEqual([[], []]);
  });

  it('keeps both arms of a constant condition as written, and what is left in a target', () => {
    const {
      written: source,
      wgsl,
      glsl,
    } = targets('  if (true) { a = sin(a); } else { a = cos(cos(a)); }');
    expect([source, wgsl, glsl]).toEqual(['2/0', '1/0', '1/0']);
  });
});

describe('the turns of a loop with branches (rules 11 and 12)', () => {
  const TWENTY = '  } else { for (let i = 0; i < 20; i++) { a = sin(a); } }';

  it('counts unknown turns once, and keeps the sign of an arm that is not the larger one', () => {
    const body = `  if (a > 1.) { for (let i = 0; i < u.n; i++) { a = sin(a); }\n${TWENTY}`;
    expect(written(body)).toBe('20+/42+');
  });

  it('counts the code before a break and a return once', () => {
    const leaving = (out: string) =>
      `  for (let i = 0; i < 10; i++) { if (a > 1.) { a = exp(exp(exp(a))); ${out} } a = sin(a); }`;
    expect(written(leaving('break;'))).toBe('12/31');
    expect(written(leaving('return vec4(a);'))).toBe('12/31');
  });

  it('counts the code after a loop with unknown turns whose turn always leaves', () => {
    expect(written('  while (a > 1.) { a = sin(a); return vec4(a); }\n  a = exp(exp(a));')).toBe(
      '2+/1+',
    );
  });

  it('gives the most that one path through one turn holds', () => {
    const cost = costIn(
      explained(
        fragment(
          '  for (let i = 0; i < 100; i++) { if (a > 1.) { a = sin(a); continue; } a = cos(cos(a)); }',
        ),
      ),
      'glsl',
    );
    expect(cost.loops.map((l) => both(l.operationsInOneTurn!))).toEqual(['2/3']);
  });
});

describe('a recursion (rule 13)', () => {
  it('counts every arm of its steps in a target, and gives no number as written', () => {
    const cost = explained(
      fragment(
        '  a = down(u.n, a);',
        'function down(n: i32, x: f32): f32 { if (n < 1) { return sin(x); } return down(n - 1, cos(x)); }',
      ),
    );
    const [entry] = cost.entries;
    expect(entry!.writtenBranches).toBeNull();
    expect(said(entry!.writtenOperations.mathCalls)).toBe(`4: ${CALLS_ITSELF}`);
    expect(count(costIn(cost, 'wgsl').operations.mathCalls)).toBe('2+');
  });
});
