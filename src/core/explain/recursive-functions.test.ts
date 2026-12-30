import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { writtenForms } from '../../compiler/explain/written-forms.js';
import { cycleOf } from '../passes/recursion.js';
import { emitModule } from '../backends/wgsl.js';
import { costIn, explained, mostRunFirst, said } from '../../testing/explained.js';
import { emittedLoops } from '../../testing/emitted-loops.js';
import { STEPS_OF_RECURSION, TOO_MANY_TURNS } from './loop-forms.js';
import { LOST_RECURSION, markOrigins } from './origins.js';
import { CALLS_ITSELF } from './runs.js';
import { RECURSION } from './turns.js';

const HEAD = `"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
function help(x: f32): f32 { return sin(x); }
`;
const FS = `@fragment
export function fs(): vec4 { return vec4(f32(go(u.n))); }
`;

const RETURNS = `${HEAD}function go(n: i32): i32 {
  if (n < 1) { return 0; }
  let m = n;
  for (let i = 0; i < 9; i++) {
    m += i32(help(f32(m)));
    if (m > 99) { return 7; }
  }
  return m + go(n - 1);
}
${FS}`;

const MUTUAL = `${HEAD}function go(n: i32): i32 {
  if (n < 1) { return 0; }
  return od(n - 1);
}
function od(n: i32): i32 {
  if (n < 1) { return 1; }
  let m = n;
  for (let i = 0; i < 9; i++) { m += i32(help(f32(m))); }
  return m + go(n - 1);
}
${FS}`;

const tablesOf = (source: string, others?: Record<string, string>) => {
  const cost = explained(source, others);
  return (['wgsl', 'glsl'] as const).map((target) => {
    const { loops, functions } = costIn(cost, target);
    return {
      loops: loops.map((l) => [
        l.at.map((p) => p.line).join(),
        said(l.turns),
        said(l.atMostInOneRun),
        l.form,
        l.copies,
        l.why.join(),
      ]),
      functions: mostRunFirst(functions).map((f) => [
        f.decl.name,
        said(f.atMostInOneRun),
        f.calledAt.map((p) => p.line).join(),
      ]),
    };
  });
};

const itself = (line: number): string => `${String(line)}: ${CALLS_ITSELF}`;
const machine = (line: number): string => `${String(line)}: ${RECURSION}`;

describe('a function that calls itself', () => {
  it('keeps the row of a loop that returns, and names it a part of the recursion', () => {
    const table = {
      loops: [
        ['5', machine(5), machine(5), 'loop', 1, RECURSION],
        ['8', 9, itself(5), 'in-recursion', 0, STEPS_OF_RECURSION],
      ],
      functions: [
        ['help', itself(5), '9'],
        ['go', itself(5), '12,15'],
        ['fs', 1, ''],
      ],
    };
    expect(tablesOf(RETURNS)).toEqual([table, table]);
  });

  it('gives each function of a cycle its row, with its calls at their own lines', () => {
    const table = {
      loops: [
        ['5,9', machine(5), machine(5), 'loop', 1, RECURSION],
        ['12', 9, itself(9), 'loop', 1, TOO_MANY_TURNS],
      ],
      functions: [
        ['help', itself(9), '12'],
        ['go', itself(5), '13,16'],
        ['od', itself(9), '7'],
        ['fs', 1, ''],
      ],
    };
    expect(tablesOf(MUTUAL)).toEqual([table, table]);
  });

  it('says that a short loop of it is written out', () => {
    const [wgsl] = tablesOf(MUTUAL.replace('i < 9', 'i < 3'));
    expect(wgsl!.loops[1]).toEqual(['12', 3, itself(9), 'written-out', 0, '']);
  });

  it('gives 0 when no turn reaches it', () => {
    const source = MUTUAL.replace(
      'return vec4(f32(go(u.n)));',
      'let a = u.k; for (let i = 0; i < 0; i++) { a += f32(go(u.n)); } return vec4(a);',
    );
    const [wgsl] = tablesOf(source);
    expect(wgsl!.functions.map(([name, most]) => [name, most])).toEqual([
      ['fs', 1],
      ['help', 0],
      ['go', 0],
      ['od', 0],
    ]);
    expect(wgsl!.loops.map((l) => l[2])).toEqual([0, 0, 0]);
  });

  it('gives the lines of a cycle that another file holds', () => {
    const lib = MUTUAL.slice(0, MUTUAL.indexOf('@fragment'))
      .replace('class U { n: i32; k: f32; }\ndeclare const u: uniform<U>;\n', '')
      .replace('function go', 'export function go');
    const cost = costIn(
      explained(
        `"use typeshade";
import { go } from "./lib.shade.ts";
@fragment
export function fs(p: builtin<"position">): vec4 { return vec4(f32(go(i32(p.x)))); }
`,
        { '/p/lib.shade.ts': lib },
      ),
      'wgsl',
    );
    const file = '/p/lib.shade.ts';
    expect(cost.loops.map((l) => l.at)).toEqual([
      [
        { file, line: 3 },
        { file, line: 7 },
      ],
      [{ file, line: 10 }],
    ]);
    expect(mostRunFirst(cost.functions).map((f) => f.calledAt)).toEqual([
      [{ file, line: 10 }],
      [
        { file: '/p/a.shade.ts', line: 4 },
        { file, line: 11 },
      ],
      [{ file, line: 5 }],
      [],
    ]);
  });

  it('changes no emitted byte, and counts the loops of the text', () => {
    for (const source of [RETURNS, MUTUAL]) {
      const { module, wgsl } = compile(source, { fileName: '/p/a.shade.ts' });
      expect(emitModule(markOrigins(module, writtenForms).module)).toBe(wgsl!);
      const { loops } = costIn(explained(source), 'wgsl');
      expect(loops.reduce((n, l) => n + l.copies, 0)).toBe(emittedLoops(wgsl!).length);
    }
  });

  it('stops with an internal error when a copy lost the functions or a loop as written', () => {
    for (const source of [RETURNS, MUTUAL]) {
      const { module } = compile(source, { fileName: '/p/a.shade.ts' });
      expect(() => markOrigins(structuredClone(module), writtenForms)).toThrow(LOST_RECURSION);
    }
    const { module } = compile(MUTUAL, { fileName: '/p/a.shade.ts' });
    const funcs = module.funcs.map((f) =>
      cycleOf(f) === undefined ? f : { ...f, body: structuredClone(f.body) },
    );
    expect(() => markOrigins({ ...module, funcs }, writtenForms)).toThrow(LOST_RECURSION);
  });
});
