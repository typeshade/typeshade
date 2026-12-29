import { describe, expect, it } from 'bun:test';
import { costIn, explained } from '../../testing/explained.js';
import { namesFrom } from './names.js';
import { fileRecord } from './report.js';
import { explainText } from './text.js';

const textOf = (source: string, atLeast = 12): string => {
  const nameOf = namesFrom(() => source);
  return explainText(
    fileRecord('a.shade.ts', explained(source), nameOf, () => 'a.shade.ts'),
    atLeast,
  );
};

const HEAD = `"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
`;

const fragment = (body: string, before: string): string => `${HEAD}${before}
@fragment
export function fs(p: builtin<"position">): vec4 {
  let a = p.x;
${body}
  return vec4(a);
}
`;

const range = (n: number): readonly number[] => Array.from({ length: n }, (_, i) => i);

const calls = (names: readonly string[]): string =>
  names.map((name, i) => `  a += ${name}(a + ${String(i)}.);`).join('\n');

const rowsOf = (text: string): readonly string[] => {
  const lines = text.split('\n');
  const from = lines.findIndex((l) => l.startsWith('  functions ')) + 1;
  const to = lines.findIndex((l) => l.startsWith('  no source line known '));
  return lines.slice(from, to).map((l) => l.trim().split(/ +/)[0]!);
};

const heavy = (i: number): string =>
  `function h${String(i)}(x: f32): f32 { let y = x; ${'y = sin(y); '.repeat(20 + i)}return y; }`;

const long = (i: number): string =>
  `function l${String(i)}(x: f32): f32 { const q = [${range(200 + i)
    .map(() => 'u.k')
    .join(', ')}, x]; return q[u.n]; }`;

const small = (i: number): string =>
  `function s${String(i)}(x: f32): f32 { return x * ${String(i + 2)}.; }`;

describe('the functions that the text shows', () => {
  it('shows the 8 with the most operations, the 8 with the most characters and the entry', () => {
    const names = [
      ...range(10).map((i) => `h${String(i)}`),
      ...range(10).map((i) => `l${String(i)}`),
      ...range(4).map((i) => `s${String(i)}`),
    ];
    const before = [...range(10).map(heavy), ...range(10).map(long), ...range(4).map(small)];
    const rows = rowsOf(textOf(fragment(calls(names), before.join('\n'))));
    expect(rows).toHaveLength(16);
    expect(rows.slice(0, 2)).toEqual(['fs', 'h9']);
    for (const i of range(7)) expect(rows).toContain(`h${String(i + 3)}`);
    expect(rows).not.toContain('h2');
    for (const i of range(8)) expect(rows).toContain(`l${String(i + 2)}`);
  }, 30_000);

  it('fills the list to 12 with the next functions of the order', () => {
    const names = range(14).map((i) => `h${String(i)}`);
    const rows = rowsOf(textOf(fragment(calls(names), range(14).map(heavy).join('\n'))));
    expect(rows).toEqual([
      ...range(7).map((i) => `h${String(13 - i)}`),
      'fs',
      ...range(4).map((i) => `h${String(6 - i)}`),
    ]);
  });

  it('shows all 12 functions of a file that has 12', () => {
    const names = range(11).map((i) => `s${String(i)}`);
    const text = textOf(fragment(calls(names), range(11).map(small).join('\n')));
    expect(rowsOf(text)).toHaveLength(12);
    expect(text).not.toContain('more function');
  });
});

describe('the order and the signs of the text', () => {
  const LOOPS = `  for (let i = 0; i < 3; i++) { a += 1.; }
  for (let i = 0; i < 20; i++) { a = a * 2.; }
  for (let i = 0; i < u.n; i++) { a = sin(cos(tan(a))); }
  for (let i = 0; i < 30; i++) { a = a * 2. + 1.; }`;

  it('sorts the loops by their one turn, and puts a loop with no turn of its own last', () => {
    const text = textOf(fragment(LOOPS, ''));
    const lines = [...text.matchAll(/^ {2}line (\d+) /gm)].map((m) => Number(m[1]));
    expect(lines).toEqual([10, 11, 9, 8]);
    expect(text).toMatch(/^ {2}line 10 +unknown +unknown +3\+? +\d+/m);
    expect(text).toMatch(/^ {2}line 8 +3 +3 +- +- +written out/m);
  });

  it('says once that the sign counts one turn, and labels the numbers that have it', () => {
    const text = textOf(fragment(LOOPS, ''));
    expect(text.match(/\+ after a number/g)).toHaveLength(1);
    expect(text).toMatch(/^ {2}math calls, unknown loops once +3\+ +3\+ +3\+$/m);
    const plain = textOf(fragment('  a = sin(a);', ''));
    expect(plain).not.toContain('after a number');
    expect(plain).toMatch(/^ {2}math calls in one run, at most +1 +1 +1$/m);
  });

  it('says which side alone counts a loop once', () => {
    const before = 'function eight(): i32 { return 8; }';
    const text = textOf(
      fragment('  if (false) { for (let i = 0; i < u.n; i++) { a = sin(a); } }', before),
    );
    expect(text).toContain('  the loop of line 8 counts as one turn as written only\n');
  });

  it('puts a number that is too large first', () => {
    const before = [
      'function grows(x: f32): f32 { let a = x; for (let i = 0; i < 2000000000; i++) { for (let j = 0; j < 2000000000; j++) { a += 1.; } } return a; }',
      heavy(0),
    ].join('\n');
    const rows = rowsOf(textOf(fragment(calls(['h0', 'grows']), before)));
    expect(rows).toEqual(['grows', 'h0', 'fs']);
  });

  it('says that the compiler wrote the most operations, when no source line has them', () => {
    const text = textOf(fragment('  const d = f64(a); a += f32(d * d + d);', ''));
    expect(text).toContain(
      '  no source line known has the most operations: the compiler wrote that code, or shared ' +
        'it with a function that this entry does not reach\n',
    );
  });

  it('says that the code can be shared with a function that the entry does not reach', () => {
    const heavyArgument = 'sin(w) * cos(w) * exp(w) + tan(w) * sqrt(w) + 1. / w';
    const source = `${HEAD}function outer(x: f32, w: f32): f32 { return inner(x, ${heavyArgument}); }
function other(x: f32): f32 { const w = u.k; return inner(x * 2., ${heavyArgument}); }
function inner(a: f32, b: f32): f32 { let y = a; for (let i = 0; i < u.n; i++) { y = y * b; } return y; }
@fragment export function one(p: builtin<"position">): vec4 { return vec4(outer(p.x, u.k)); }
@fragment export function two(p: builtin<"position">): vec4 { return vec4(other(p.x)); }
`;
    const [one, two] = textOf(source).split('two, @fragment');
    expect(two).toMatch(/^ {2}no source line known +5 +6 /m);
    expect(two).toContain('or shared it with a function that this entry does not reach');
    expect(one).not.toContain('has the most operations');
  });

  it('says nothing about no source line while one function has more operations', () => {
    const before = `function big(x: f32): f32 { let y = x; ${'y = sin(y) * 2.; '.repeat(200)}return y; }`;
    const text = textOf(fragment('  const d = f64(a); a += f32(d * d + d) + big(a);', before));
    expect(text).toMatch(/^ {2}no source line known +\d+ +[1-9]/m);
    expect(text).not.toContain('has the most operations');
  });

  it('says no side of a recursion apart, which has no number as written', () => {
    const before =
      'function down(n: i32): f32 { if (n < 1) { return 0.; } return 1. + down(n - 1); }';
    const text = textOf(fragment('  a += down(u.n);', before));
    expect(text).toMatch(/^ {2}arithmetic, unknown loops once +unknown +\d+\+ +\d+\+$/m);
    expect(text).not.toMatch(/counts as one turn .* only$/m);
  });

  it('gives the reason of a total that is too large, and no sign to it', () => {
    const text = textOf(
      fragment(
        '  for (let i = 0; i < 90000000; i++) {\n    for (let j = 0; j < 90000000; j++) { a += 1.; }\n  }\n  for (let k = 0; k < u.n; k++) { a += 1.; }',
        '',
      ),
    );
    expect(text).toMatch(/^ {2}arithmetic, unknown loops once +unknown +unknown +unknown$/m);
    expect(text).toMatch(/^ {2}unknown, line \d+: the number is too large to count exactly$/m);
  });

  it('shows the operations of WGSL for each function and loop when GLSL has others', () => {
    const before =
      'function ins(x: u32): u32 { return insertBits(x, 5, 1, 3) + extractBits(x, 1, 3); }';
    const source = fragment('  for (let i = 0; i < u.n; i++) { a += f32(ins(u32(a))); }', before);
    const cost = explained(source);
    const numbers = (target: 'wgsl' | 'glsl') => {
      const { functions, loops } = costIn(cost, target);
      const ins = functions.find((f) => f.decl.name === 'ins')!.operations;
      const turn = loops[0]!.operationsInOneTurn!;
      return [ins, turn].map((o) => [o.mathCalls.value, o.arithmetic.value]);
    };
    expect(numbers('wgsl')).toEqual([
      [2, 1],
      [2, 4],
    ]);
    expect(numbers('glsl')).toEqual([
      [1, 3],
      [1, 6],
    ]);
    const text = textOf(source);
    expect(text).toMatch(/^ {2}ins +4 +unknown +2\+ +1\+ /m);
    expect(text).toMatch(/^ {2}line \d+ +unknown +unknown +2 +4 /m);
  });
});
