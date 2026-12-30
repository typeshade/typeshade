import { describe, expect, it } from 'bun:test';
import { recordOf } from '../../testing/explained.js';
import type { Operations } from '../../core/explain/operations.js';
import type { BranchRow } from './branch-rows.js';
import type { EntryRecord } from './report.js';
import { explainText } from './text.js';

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

const numbers = (o: Operations | null): string =>
  o === null
    ? 'never'
    : [o.mathCalls, o.arithmetic]
        .map((c) => `${String(c.value)}${c.countedOnce.length > 0 ? '+' : ''}`)
        .join('/');

const entryOf = (source: string, others?: Record<string, string>): EntryRecord =>
  recordOf(source, others).entries[0]!;

const nameIn = (e: EntryRecord, b: BranchRow): string => e.forText.functionNames.get(b.function!)!;

const rows = (source: string, others?: Record<string, string>): readonly (readonly string[])[] => {
  const entry = entryOf(source, others);
  return entry.writtenBranches!.map((b) => [
    nameIn(entry, b),
    ...b.arms.map(
      (a) => `${String(a.line)}:${String(a.column)} ${a.kind} ${numbers(a.operations)}`,
    ),
  ]);
};

const textOf = (source: string): string =>
  explainText(recordOf(source), Infinity).split('one run, by branch')[1]!.split('\n\n')[0]!;

describe('the arms of a branch (rule 9)', () => {
  it('names each arm of an else-if chain at its word, and a later arm holds the tests before it', () => {
    expect(
      rows(
        fragment(`  if (a > 1.) {
    a = sin(a);
  } // else
  else if (a * 2. > 3.) {
    a = cos(cos(a));
  } else {
    a = 1.;
  }`),
      ),
    ).toEqual([['fs', '8:3 if 1/1', '11:3 else if 2/3', '13:5 else 0/3']]);
  });

  it('keeps one chain when a test of it changes a variable', () => {
    const bump = 'let calls = 0.;\nfunction bump(x: f32): f32 { calls += 1.; return sin(x); }';
    expect(
      rows(
        fragment(
          '  if (a > 1.) { a = exp(a); }\n  else if (bump(a) > 2.) { a = 2.; }\n  else if (a > 3.) { a = exp(exp(a)); }',
          bump,
        ),
      ),
    ).toEqual([
      ['fs', '9:3 if 1/1', '10:3 else if 1/3', '11:3 else if 3/4', '9:3 if not taken 1/4'],
    ]);
  });

  it('keeps an if that stands in a block of an else as a branch of its own', () => {
    expect(
      rows(fragment('  if (a > 1.) { a = sin(a); } else { if (a > 2.) { a = exp(exp(a)); } }')),
    ).toEqual([
      ['fs', '8:3 if 1/1', '8:31 else 2/2'],
      ['fs', '8:38 if 2/2', '8:38 if not taken 0/2'],
    ]);
  });

  it('names the cases, one for labels with one body, and the case that is not there', () => {
    expect(
      rows(
        fragment(`  switch (u.n) {
    case 1:
    case 2: a = sin(a); break;
    case 3: a = a * a; break;
  }
  switch (u.n) { default: a = a * 2.; break; case 4: a = cos(a); }`),
      ),
    ).toEqual([
      ['fs', '9:5 case 2/1', '11:5 case 1/2', '8:3 no case taken 1/1'],
      ['fs', '13:46 case 2/1', '13:18 default 1/2'],
    ]);
  });

  it('names the sides of ?:, of ?? and of ??=', () => {
    const opt = `function opt(x: f32, k?: f32): f32 { return k ?? cos(x); }
function set(x: f32, k?: f32): f32 { k ??= exp(exp(x)); return k; }`;
    expect(rows(fragment('  a = a > 1. ? sin(a) : a;\n  a = opt(a) + set(a);', opt))).toEqual([
      ['set', '5:40 absent 4/3', '5:40 present 2/3'],
      ['opt', '4:47 present 3/3', '4:47 absent 4/3'],
      ['fs', '9:14 ? 4/3', '9:23 : 3/3'],
    ]);
  });

  it('gives the file of a branch in another file, also when a test of it changes a variable', () => {
    const others = {
      '/p/lib.shade.ts': `"use typeshade";
let calls = 0.;
function bump(x: f32): f32 { calls += 1.; return sin(x); }
export function noise(x: f32): f32 { return x > 1. ? bump(x) : x; }
`,
    };
    const source = `"use typeshade";
import { noise } from "./lib.shade.ts";
@fragment
export function fs(): vec4 { return vec4(noise(1.)); }
`;
    expect(rows(source, others)).toEqual([['noise', '4:52 ? 1/2', '4:62 : 0/1']]);
    expect(entryOf(source, others).writtenBranches![0]!.file).toBe('lib.shade.ts');
    const text = explainText(recordOf(source, others), Infinity);
    expect(text).toContain('  line 4 of lib.shade.ts  ?  noise           1           2\n');
  });

  it('has a row for a branch in a method, a constructor, a generic class and a callback', () => {
    const before = `class Box<T> { v: T; constructor(v: T) { this.v = v; if (u.k > 1.) { this.v = v; } }
  pick(c: bool, o: T): T { return c ? this.v : o; } }
function twice(f: (x: f32) => f32, x: f32): f32 { return f(f(x)); }`;
    const body = `  const b = new Box<f32>(a);
  a = b.pick(a > 1., 2.);
  a = twice((x) => { if (x > 1.) { return sin(x); } return x; }, a);`;
    expect(rows(fragment(body, before))).toEqual([
      ['(arrow function, line 12)', '12:22 if 2/4', '12:22 if not taken 0/4'],
      ['new Box', '4:54 if 2/4', '4:54 if not taken 2/4'],
      ['Box.pick', '5:37 ? 2/4', '5:46 : 2/4'],
    ]);
  });

  it('has no row for && and ||, for select(), for ?. and for a call on a union', () => {
    const before = `class Disc { r: f32 = 1.; area(): f32 { return sin(this.r); } }
class Ring extends Disc { w: f32 = 1.; area(): f32 { return exp(this.w); } }`;
    const body = `  const hit = a > 1. && sin(a) > 2. || cos(a) > 1.;
  a = select(sin(a), cos(a), hit);
  let s: Disc = new Disc();
  a += s.area();`;
    expect(rows(fragment(body, before))).toEqual([]);
  });
});

describe('what a row counts (rule 7)', () => {
  it('counts one whole run that reaches the branch and takes the arm each time', () => {
    const body = `  if (a > 1.) {
    for (let i = 0; i < 10; i++) {
      if (a > 2.) { a = sin(a); } else { a = cos(cos(a)); }
    }
  } else {
    a = exp(a);
    for (let i = 0; i < 50; i++) { a = sqrt(a); }
  }`;
    expect(rows(fragment(body))).toEqual([
      ['fs', '8:3 if 20/32', '12:5 else 51/102'],
      ['fs', '10:7 if 10/32', '10:35 else 20/32'],
    ]);
  });

  it('takes the arm in each call of a function', () => {
    const heavy = 'function heavy(x: f32): f32 { if (x > 1.) { return sin(sin(x)); } return x; }';
    expect(rows(fragment('  a = heavy(a) + heavy(a) + exp(a);', heavy))).toEqual([
      ['heavy', '4:31 if 5/4', '4:31 if not taken 1/4'],
    ]);
  });

  it('takes the arm that leaves a loop in the turn that reaches it', () => {
    const body = `  for (let i = 0; i < 10; i++) {
    if (a > 1.) { a = exp(exp(exp(a))); break; }
    a = sin(a);
  }`;
    expect(rows(fragment(body))).toEqual([['fs', '9:5 if 3/2', '9:5 if not taken 10/31']]);
  });

  it('counts one turn of a loop with unknown turns, with the sign on each arm', () => {
    const body = '  for (let i = 0; i < u.n; i++) { if (a > 1.) { a = sin(a); } }\n  a = cos(a);';
    expect(rows(fragment(body))).toEqual([['fs', '8:35 if 2+/3+', '8:35 if not taken 1/3+']]);
  });

  it('gives no number for a branch that no run reaches', () => {
    const body = '  for (let i = 0; i < 0; i++) { if (a > 1.) { a = sin(a); } }';
    expect(rows(fragment(body))).toEqual([['fs', '8:33 if never', '8:33 if not taken never']]);
  });
});

describe('the rows in the text (rules 9, 10 and 13)', () => {
  const branch = (i: number): string =>
    `  if (a > ${String(i)}.) { a = ${'sin('.repeat(i)}a${')'.repeat(i)}; }`;

  it('shows the 8 branches whose arms hold the most, and counts the others', () => {
    const body = [...Array(10).keys()].map((i) => branch(i + 1)).join('\n');
    const text = textOf(fragment(`${body}\n  if (a > 1.) { a = 2.; }`));
    const lines = [...text.matchAll(/line (\d+) {2}if {2,}fs/g)].map((m) => Number(m[1]));
    expect(lines).toEqual([17, 16, 15, 14, 13, 12, 11, 10]);
    expect(text).toContain(
      '\n  and 2 more branches, and 1 branch with no operation; --format json gives all',
    );
  });

  it('gives the column when two branches of one function start on one line', () => {
    expect(textOf(fragment('  a = a > 1. ? sin(a) : a; a = a > 2. ? cos(cos(a)) : a;'))).toBe(
      `  in  math calls  arithmetic
  line 8:39  ?        fs           3           2
  line 8:53  :        fs           1           2
  line 8:14  ?        fs           3           2
  line 8:23  :        fs           2           2`,
    );
  });

  it('says how many branches there are when none holds an operation', () => {
    expect(textOf(fragment('  if (a > 1.) { a = 2.; }'))).toBe(
      ': 1 branch with no operation; --format json gives all',
    );
    expect(explainText(recordOf(fragment('  a = sin(a);')), 12)).not.toContain('by branch');
  });

  it('gives the reason in place of the rows with a recursion', () => {
    const down = 'function down(n: i32): i32 { if (n < 1) { return 0; } return down(n - 1); }';
    const source = fragment('  a = f32(down(u.n));', down);
    expect(entryOf(source).writtenBranches).toBeNull();
    expect(textOf(source)).toBe(
      ': not counted, line 4: it calls itself, directly or through another function',
    );
  });
});
