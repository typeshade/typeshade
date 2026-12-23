// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';

const DECLARATIONS = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
class Inner { f: f32; a: array<f32, 2>; }
let ga: array<f32, 2> = [1., 2.];
let gz: array<f32, 2> = [1., 2.];
let gv: vec2 = vec2(1., 2.);
let gw: array<vec2, 2> = [vec2(1., 2.), vec2(3., 4.)];
let gi: i32 = 0;
let n: f32 = 0.;
function call(): f32 { ga = [31., 41.]; gv = vec2(31., 41.); gi = 1; n += 10.; return 7.; }
function maybe(): f32 | undefined { return call(); }
function inner(): Inner | undefined { return { f: call(), a: [7., 8.] }; }
function look(): f32 | undefined { return n; }
function lookInner(): Inner | undefined { return { f: n, a: [n, n] }; }
function bump(): f32 { n += 1.; return n; }
function add(a: f32, b: f32 = 3.): f32 { return a + b; }
function twice(a: f32): f32 { return a * 2.; }
function dropsOne(g: (a: f32, b?: f32) => f32): f32 { return g(1., call()); }
function dropsSeen(g: (a: f32, b?: f32) => f32): f32 { return bump() + g(n, call()); }
`;

const program = (body: string): string =>
  `${DECLARATIONS}@compute([1, 1, 1]) export function k(): void {\n  let on = gi === 0; ${body}\n}\n`;

function gives(body: string, want: readonly number[]): string {
  const { result } = bothTake(program(body), { allowedWarnings: ['gi is written in call'] });
  for (const make of [compileModule, compileModuleJs]) {
    const cpu = make(result.module);
    const out = want.map(() => 0);
    cpu.setBinding('out', out);
    cpu.dispatch('k', 1);
    expect(out, make.name).toEqual([...want]);
  }
  return result.wgsl ?? '';
}

const entryOf = (wgsl: string): string => wgsl.slice(wgsl.indexOf('fn k('));

const WRITING: readonly (readonly [string, string, number])[] = [
  ['??', '(maybe() ?? 3.)', 7],
  ['?:', '(on ? (maybe() ?? 3.) : 2.)', 7],
  ['&&', '(on && (maybe() ?? 3.) > 2. ? 10. : 20.)', 10],
  ['||', '(!on || (maybe() ?? 3.) > 2. ? 10. : 20.)', 10],
  ['?.', '(inner()?.f ?? 3.)', 7],
  ['?.[]', '(inner()?.a[1] ?? 3.)', 8],
  ['an omitted argument', 'dropsOne(twice)', 2],
];

const READING: readonly (readonly [string, string, number])[] = [
  ['??', '(look() ?? 3.)', 1],
  ['?:', '(on ? (look() ?? 3.) : 2.)', 1],
  ['&&', '(on && (look() ?? 3.) > 0. ? 10. : 20.)', 10],
  ['||', '(!on || (look() ?? 3.) > 0. ? 10. : 20.)', 10],
  ['?.', '(lookInner()?.f ?? 3.)', 1],
  ['?.[]', '(lookInner()?.a[1] ?? 3.)', 1],
];

describe('a call that the front end moves into a temporary keeps its place (Rule 7.9, #2746)', () => {
  for (const [name, call, value] of WRITING) {
    it(`${name}: a read on the left keeps the value from before the call`, () => {
      gives(`out[0] = ga[0] + ${call}; out[1] = ga[0];`, [1 + value, 31]);
      gives(`out[0] = add(n, ${call});`, [value]);
      gives(`n += ${call}; out[0] = n;`, [value]);
      gives(`const a = ga[0], b = ${call}, c = ga[0]; out[0] = a; out[1] = b; out[2] = c;`, [
        1,
        value,
        31,
      ]);
    });

    it(`${name}: an index on the left of an assignment is read before the call`, () => {
      gives(`gz[gi] = ${call}; out[0] = gz[0]; out[1] = gz[1];`, [value, 2]);
      gives(`gw[gi].xy = vec2(${call}, 9.); out[0] = gw[0].x; out[1] = gw[1].x;`, [value, 3]);
      gives(`gw[gi].yx += vec2(1., ${call}); out[0] = gw[0].x; out[1] = gw[0].y;`, [1 + value, 3]);
    });

    it(`${name}: a place of an array pattern runs the call after the list and the earlier stores`, () => {
      gives(`[gz[i32(${call} * 0.)], gz[1]] = [ga[0], 5.]; out[0] = gz[0];`, [1]);
      gives(`[gv, gw[i32(${call} * 0.)]] = [vec2(5., 6.), vec2(8., 9.)]; out[0] = gv.x;`, [31]);
      gives(`[n, gz[i32(${call} * 0.)]] = [5., 6.]; out[0] = n; out[1] = gz[0];`, [15, 6]);
    });

    it(`${name}: a condition reads its left side first, and the second test waits for the first`, () => {
      gives(`if (ga[0] + ${call} > 25.) { out[0] = 1.; } else { out[0] = 2.; }`, [2]);
      gives(`if (on) { out[0] = 1.; } else if (${call} > 0.) { out[0] = 2.; } out[1] = n;`, [1, 0]);
    });
  }

  for (const [name, read, value] of READING)
    it(`${name}: a call that writes on the left runs before the moved read`, () => {
      gives(`out[0] = bump() + ${read};`, [1 + value]);
      gives(`const a = bump(), b = ${read}; out[0] = a; out[1] = b;`, [1, value]);
      gives(
        `[n, gz[i32(${read} > 0. ? 1. : 0.)]] = [5., 6.]; out[0] = gz[0]; out[1] = gz[1];`,
        [1, 6],
      );
    });

  it('an argument that the called function does not take runs after the arguments on its left', () => {
    gives('out[0] = n + dropsSeen(twice) + n;', [0 + 1 + 2 + 11]);
  });

  it('an optional value handed to a default parameter keeps its place', () => {
    gives(
      'let o: f32 | undefined = look(); const h = (): f32 => { o = undefined; return 1.; }; ' +
        'out[0] = add(1., o) + h() + add(1., o);',
      [1 + 1 + 4],
    );
  });

  it('a call in a later place of a pattern writes over the store of an earlier place', () => {
    gives(
      'const poke = (): f32 | undefined => { ga[0] = 9.; return 7.; }; ' +
        '[ga[0], gz[i32(poke() ?? 1.) - 7]] = [5., 7.]; out[0] = ga[0]; out[1] = ga[1]; out[2] = gz[0];',
      [9, 2, 7],
    );
  });

  it('a call in the right operand of a second ?? runs after the reads of the first', () => {
    gives('out[0] = ga[0] + (maybe() ?? 3.) + ga[0] + (maybe() ?? 3.);', [1 + 7 + 31 + 7]);
  });

  it('a variable that a function value shares keeps the order of its declaration', () => {
    gives(
      'let q = ga[0] + (maybe() ?? 3.); const h = (): f32 => { q += 0.; return q; }; ' +
        'const g = h; out[0] = g();',
      [8],
    );
  });

  it('the start of a loop and a selector read their left side before the call', () => {
    gives('for (n = ga[0] + (maybe() ?? 3.); n < 20.; n += 20.) { out[0] = n; }', [8]);
    gives(
      'switch (gi + i32(maybe() ?? 3.)) { case 7: { out[0] = 1.; break; } default: { out[0] = 2.; } }',
      [1],
    );
    gives('let o: f32 | undefined = undefined; o ??= ga[0] + (maybe() ?? 3.); out[0] = o;', [8]);
  });

  it('adds no temporary where the call does not write what the left side reads', () => {
    const wgsl = gives('out[0] = gz[0] + (maybe() ?? 3.);', [8]);
    expect(entryOf(wgsl)).not.toContain('_seq');
  });

  it('the read on the left is the one temporary that the order adds', () => {
    const wgsl = gives('out[0] = ga[0] + (maybe() ?? 3.);', [8]);
    expect(entryOf(wgsl)).toContain(
      'let _seq0 = ga[0];\n  var _opt: _opt_f32_;\n  maybe_into(&_opt);',
    );
    expect(entryOf(wgsl)).not.toContain('_seq1');
  });

  it('a call in the condition of an else if runs after the first condition is false (issue 2897)', () => {
    const chain = (first: string): string =>
      `if (ga[0] > ${first}) { ga[1] = 1.; } else if ((maybe() ?? 3.) > 0.) { ga[1] = 3.; } ` +
      'out[0] = ga[0]; out[1] = ga[1];';
    gives(chain('0.'), [1, 1]);
    gives(chain('5.'), [31, 3]);
  });
});
