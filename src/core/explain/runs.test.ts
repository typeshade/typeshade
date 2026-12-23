import { describe, expect, it } from 'bun:test';
import { costIn, explained, mostRunFirst, said } from '../../testing/explained.js';
import { TOO_LARGE } from './count.js';
import { CALLS_ITSELF } from './runs.js';
import { COUNTER_CHANGED, NOT_COUNTED, RECURSION } from './turns.js';

const HEAD = `"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
`;

const fragment = (body: string, before = ''): string => `${HEAD}${before}
@fragment
export function fs(): vec4 {
  let a = u.k;
${body}
  return vec4(a);
}
`;

const loopsOf = (source: string, others?: Record<string, string>) =>
  costIn(explained(source, others), 'wgsl').loops.map((l) => ({
    line: l.at[0]!.line,
    turns: said(l.turns),
    most: said(l.atMostInOneRun),
  }));

const functionsOf = (source: string, others?: Record<string, string>) =>
  Object.fromEntries(
    mostRunFirst(costIn(explained(source, others), 'wgsl').functions).map((f) => [
      f.decl.name,
      { most: said(f.atMostInOneRun), at: f.calledAt.map((p) => p.line) },
    ]),
  );

describe('the turns of a loop', () => {
  it('counts a loop with constant bounds, in each direction and with a factor', () => {
    const turns = (header: string) =>
      loopsOf(fragment(`  for (${header}) { a += sin(a); }`))[0]!.turns;
    expect(turns('let i = 0; i < 264; i++')).toBe(264);
    expect(turns('let i = 10; i > 0; i -= 3')).toBe(4);
    expect(turns('let i = 1; i < 128; i *= 2')).toBe(7);
    expect(turns('let i = 0; i <= 2000000000; i++')).toBe(2000000001);
  });

  it('says unknown for a bound, a counter or a test that it does not know', () => {
    const at8 = `8: ${NOT_COUNTED}`;
    for (const loop of [
      'for (let i = 0; i < u.n; i++) { a += sin(a); }',
      'for (let x = 0.; x < 1.; x += 0.125) { a += sin(a + x); }',
      'while (a < 40.) { a += 1.; }',
      'for (let i = 0; i < Q; i++) { a += sin(a); }',
    ])
      expect(loopsOf(fragment(`  ${loop}`, 'declare const Q: override<i32>;'))).toEqual([
        { line: 8, turns: at8, most: at8 },
      ]);
  });

  it('says unknown when the body can change the counter, also through a function', () => {
    const changed = `9: ${COUNTER_CHANGED}`;
    for (const body of ['i = 0;', 'const back = () => { i = 0; }; back();'])
      expect(
        loopsOf(fragment(`\n  for (let i = 0; i < 10; i++) { if (a > 2.) { ${body} } a += 1.; }`)),
      ).toEqual([{ line: 9, turns: changed, most: changed }]);
  });

  it('counts a loop in a function that calls itself, and says unknown for its runs', () => {
    const loops = loopsOf(
      fragment(
        '  a += f32(down(u.n));',
        'function down(n: i32): i32 { if (n < 1) { return 0; } let m = n; for (let i = 0; i < 9; i++) { m += i * n; } return m + down(n - 1); }',
      ),
    );
    expect(loops).toEqual([
      { line: 4, turns: `4: ${RECURSION}`, most: `4: ${RECURSION}` },
      { line: 4, turns: 9, most: `4: ${CALLS_ITSELF}` },
    ]);
  });
});

describe('the turns and the calls in one run of the entry', () => {
  it('multiplies through loops and calls, and adds each call', () => {
    const source = fragment(
      `  for (let i = 0; i < 20; i++) { a = heavy(a); for (let j = 0; j < 30; j++) { a = heavy(a); } }
  a = heavy(a) + heavy(a * 2.);`,
      'function heavy(x: f32): f32 { let s = x; for (let i = 0; i < 12; i++) { s += sin(s); } return s; }',
    );
    expect(functionsOf(source)).toEqual({
      heavy: { most: 622, at: [8, 8, 9, 9] },
      fs: { most: 1, at: [] },
    });
    expect(loopsOf(source)).toEqual([
      { line: 4, turns: 12, most: 7464 },
      { line: 8, turns: 30, most: 600 },
      { line: 8, turns: 20, most: 20 },
    ]);
  });

  it('counts a call in the test of a loop once more than the turns', () => {
    const source = fragment(
      '  for (let i = 0; i < 5; i++) { a += 1.; }\n  while (near(a)) { a += 1.; }',
      'function near(x: f32): bool { return x < 3.; }',
    );
    expect(functionsOf(source).near).toEqual({ most: `9: ${NOT_COUNTED}`, at: [9] });
  });

  it('gives 0 for a loop with no turn, whatever it holds', () => {
    const source = fragment(
      '  for (let i = 0; i < 0; i++) { while (a < 1.) { a += 1.; } a += slow(a); }',
      'function slow(x: f32): f32 { return sin(x); }',
    );
    expect(loopsOf(source).map((l) => l.most)).toEqual([0, 0]);
    expect(functionsOf(source).slow!.most).toBe(0);
  });

  it('gives no product that is too large to be exact', () => {
    const source = fragment(
      '  for (let i = 0; i < 2000000000; i++) { for (let j = 0; j < 2000000000; j++) { a += 1.; } }',
    );
    expect(loopsOf(source).map((l) => l.most)).toEqual([`8: ${TOO_LARGE}`, 2000000000]);
  });
});

describe('the forms that a function is written in', () => {
  it('adds the versions of a generic function and of a function that takes a function', () => {
    const cost = costIn(
      explained(
        fragment(
          `  a += pick(1., a) + pick(vec2(1.), vec2(a)).x;
  a += twice((x) => x * 3., a) + twice((x) => x + 1., a);`,
          `function pick<T>(p: T, q: T): T { return q; }
function twice(f: (x: f32) => f32, x: f32): f32 { return f(x) + f(x + 1.); }`,
        ),
      ),
      'wgsl',
    );
    const rows = mostRunFirst(cost.functions).map((f) => [
      (f.decl.nameSpan ?? f.decl.span)!.line + 1,
      said(f.atMostInOneRun),
      f.calledAt.map((p) => p.line),
    ]);
    expect(rows).toEqual([
      [4, 2, [9, 9]],
      [5, 2, [10, 10]],
      [10, 2, [5, 5]],
      [10, 2, [5, 5]],
      [7, 1, []],
    ]);
  });

  it('counts the constructor, a getter and a method of a class', () => {
    const rows = functionsOf(
      fragment(
        '  const b = new Ball(2.);\n  for (let i = 0; i < 20; i++) { a += b.area + b.grow(a); }',
        'class Ball { r: f32; constructor(r: f32) { this.r = r; } get area(): f32 { return this.r; } grow(k: f32): f32 { return this.r * k; } }',
      ),
    );
    expect(rows).toEqual({
      Ball_get_area: { most: 20, at: [9] },
      Ball_grow: { most: 20, at: [9] },
      Ball_new: { most: 1, at: [8] },
      fs: { most: 1, at: [] },
    });
  });

  it('puts the loop of an array method, and what it calls, at the line of the call', () => {
    const cost = costIn(
      explained(
        fragment(
          '  const xs = Array.from({ length: 12 }, (_, i) => f32(i) * u.k);\n  a += xs.reduce((s, x) => s + sin(x), 0.);',
        ),
      ),
      'wgsl',
    );
    expect(cost.loops.map((l) => [l.at.map((p) => p.line), l.byCompiler, said(l.turns)])).toEqual([
      [[8], true, 12],
      [[9], true, 12],
    ]);
    expect(
      mostRunFirst(cost.functions).map((f) => [
        said(f.atMostInOneRun),
        f.calledAt.map((p) => p.line),
      ]),
    ).toEqual([
      [12, [8]],
      [12, [9]],
      [1, []],
    ]);
  });

  it('gives the file of a loop and of a function that another file holds', () => {
    const cost = costIn(
      explained(
        `"use typeshade";
import { noise } from "./lib.shade.ts";
@fragment
export function fs(): vec4 { return vec4(noise(1.)); }
`,
        {
          '/p/lib.shade.ts': `"use typeshade";
export function noise(x: f32): f32 { let s = x; for (let i = 0; i < 16; i++) { s += sin(s); } return s; }
`,
        },
      ),
      'wgsl',
    );
    expect(cost.loops[0]!.at).toEqual([{ file: '/p/lib.shade.ts', line: 2 }]);
    expect(cost.functions.map((f) => f.decl.span!.file)).toContain('/p/lib.shade.ts');
  });
});
