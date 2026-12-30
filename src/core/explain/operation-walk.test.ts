import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { writtenForms } from '../../compiler/explain/written-forms.js';
import { costIn, explained } from '../../testing/explained.js';
import type { ModuleDecl } from '../ir/index.js';
import { TOO_LARGE } from './count.js';
import { explainModule, type EntryCost, type TargetCost } from './explain.js';
import type { OperationCount, Operations } from './operations.js';
import { CALLS_ITSELF } from './runs.js';
import { NOT_COUNTED, RECURSION } from './turns.js';

const HEAD = `"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
`;

const fragment = (body: string, before = ''): string => `${HEAD}${before}
@fragment
export function fs(p: builtin<"position">): vec4 {
  let a = p.x;
${body}
  return vec4(a);
}
`;

const said = (c: OperationCount): number | string => {
  if (c.value === null) return c.unknown.map((u) => u.reason).join('; ');
  return c.countedOnce.length === 0 ? c.value : `${String(c.value)}+`;
};

const both = (o: Operations | null) =>
  o === null ? null : [said(o.mathCalls), said(o.arithmetic)];

const rows = (t: TargetCost) =>
  Object.fromEntries(t.functions.map((f) => [f.decl.name, both(f.operations)]));

const turns = (t: TargetCost) =>
  t.loops.map((l) => [l.at[0]!.line, l.form, both(l.operationsInOneTurn)]);

const report = (source: string) => {
  const cost = explained(source);
  const entry: EntryCost = cost.entries[0]!;
  const wgsl = costIn(cost, 'wgsl');
  return {
    entry,
    wgsl,
    written: both(entry.writtenOperations),
    total: both(wgsl.operations),
  };
};

const bothCompute = (body: string) => {
  const cost = explained(`"use typeshade";
declare const out: storage<f32[], "read_write">;
function bump(x: f32): f32 { out[0] = out[0] + 1.; return sin(x) * 2.; }
@compute([1])
export function cs(id: builtin<"global_invocation_id">): void {
  let a = f32(id.x);
${body}
  out[1] = a;
}
`);
  return { entry: cost.entries[0]!, wgsl: costIn(cost, 'wgsl') };
};

const WAVE = 'function wave(x: f32): f32 { return sin(x) * 2.; }';

describe('the operations of loops and calls', () => {
  it('counts every turn, one test more than the turns, and every call', () => {
    const { written, total, wgsl } = report(
      fragment('  for (let i = 0; i < 10; i++) { a = wave(a) + wave(a + 1.); }', WAVE),
    );
    expect([written, total]).toEqual([
      [20, 61],
      [20, 61],
    ]);
    expect(rows(wgsl)).toEqual({ fs: [0, 41], wave: [20, 20] });
    expect(turns(wgsl)).toEqual([[8, 'loop', [2, 6]]]);
  });

  it('counts the largest arm of a branch, with the tests before it', () => {
    const { total } = report(
      fragment(
        '  if (a > 1.) { a = sin(a); } else if (a > 0.) { a = cos(a); } else { a = tan(a); }',
      ),
    );
    expect(total).toEqual([1, 2]);
  });

  it('counts a loop with unknown turns once, with a sign on each number that it holds', () => {
    const { written, total, wgsl } = report(
      fragment('  a = a * 2.;\n  for (let i = 0; i < u.n; i++) { a += 1.; }'),
    );
    expect([written, total]).toEqual([
      [0, '4+'],
      [0, '4+'],
    ]);
    expect(wgsl.operations.arithmetic.countedOnce).toEqual([
      { file: '/p/a.shade.ts', line: 9, reason: NOT_COUNTED },
    ]);
  });

  it('gives the sign to the numbers of a function that runs in such a loop', () => {
    const { wgsl } = report(
      fragment('  for (let i = 0; i < u.n; i++) { a = wave(a); }\n  a = wave(a);', WAVE),
    );
    expect(rows(wgsl)).toEqual({ fs: [0, '2+'], wave: ['2+', '2+'] });
  });

  it('counts an inner loop with unknown turns once in the turn of the outer one', () => {
    const { wgsl } = report(
      fragment(
        '  for (let i = 0; i < 20; i++) {\n    for (let j = 0; j < u.n; j++) { a = sin(a); }\n  }',
      ),
    );
    expect(turns(wgsl)).toEqual([
      [9, 'loop', [1, 2]],
      [8, 'loop', ['1+', '4+']],
    ]);
  });

  it('counts the calls of an array method in the loop that the compiler wrote for it', () => {
    const { written } = report(
      fragment(
        '  const xs = [a, a + 1.];\n  a += xs.map((x) => sin(x)).reduce((s, x) => s + x, 0.);',
      ),
    );
    expect(written![0]).toBe(2);
  });
});

describe('the operations of what the compiler changes', () => {
  it('gives an unrolled loop and a removed one no number for one turn', () => {
    const { written, total, wgsl } = report(
      fragment(
        '  for (let i = 0; i < 4; i++) { a += sin(a); }\n  for (let i = 0; i < 0; i++) { a += cos(a); }',
      ),
    );
    expect([written, total]).toEqual([
      [4, 14],
      [4, 4],
    ]);
    expect(turns(wgsl)).toEqual([
      [8, 'written-out', null],
      [9, 'removed', null],
    ]);
  });

  it('takes the numbers of one turn from the copy that holds the most', () => {
    const { written, total, wgsl } = report(
      fragment(
        '  a += pick(true, a) + pick(false, a);',
        'function pick(on: bool, x: f32): f32 { let s = x; for (let i = 0; i < 20; i++) { if (on) { s += sin(cos(s)); } s += 1.; } return s; }',
      ),
    );
    expect(written![0]).toBe(80);
    expect(total![0]).toBe(40);
    expect(wgsl.loops.map((l) => l.copies)).toEqual([2]);
    expect(turns(wgsl)).toEqual([[4, 'loop', [2, 4]]]);
  });

  it('counts a computation that the compiler merges once', () => {
    const { written, total } = report(fragment('  a += sin(a * 2.) + sin(a * 2.);'));
    expect([written, total]).toEqual([
      [2, 4],
      [1, 3],
    ]);
  });

  it('gives the arithmetic of f64 that the compiler writes to no source line', () => {
    const { written, total, wgsl } = report(fragment('  const d = f64(a); a += f32(d * d + d);'));
    expect(written).toEqual([0, 3]);
    const none = wgsl.noSourceLineOperations.arithmetic.value!;
    expect(none).toBeGreaterThan(10);
    expect((total![1] as number) - none).toBe(wgsl.functions[0]!.operations.arithmetic.value!);
  });
});

describe('the operations of a spelling of several operations', () => {
  it('counts mod once, with a plain operand and with a call among them', () => {
    const { written, total } = report(fragment('  a += mod(a, u.k);\n  a += mod(sin(a), u.k);'));
    expect([written, total]).toEqual([
      [3, 2],
      [3, 2],
    ]);
  });

  it('counts %, an integer /, fma, the bit functions and a conversion once in GLSL', () => {
    const cost = explained(
      fragment(
        '  const n = u.n; const m = n % 3 + n / 5 + i32(a) + countOneBits(n) + firstLeadingBit(n);\n  a += f32(m) + fma(a, a, a);',
      ),
    );
    for (const target of ['wgsl', 'glsl'] as const)
      expect(both(costIn(cost, target).operations)).toEqual([3, 8]);
  });
});

describe('the operations of a console call', () => {
  const HEAVY = 'function heavy(x: f32): f32 { return sin(x) * cos(x); }';

  it('counts none of its arguments, which no target evaluates', () => {
    const { written, total, wgsl, entry } = report(
      fragment(
        '  for (let i = 0; i < 100; i++) { console.log("h", heavy(a), a * 2., sin(a)); a += 1.; }',
        HEAVY,
      ),
    );
    expect([written, total]).toEqual([
      [0, 301],
      [0, 301],
    ]);
    expect(rows(wgsl)).toEqual({ fs: [0, 301], heavy: [0, 0] });
    expect(turns(wgsl)).toEqual([[8, 'loop', [0, 3]]]);
    if (!('loops' in entry.glsl)) throw new Error('no numbers for glsl');
    expect(both(entry.glsl.operations)).toEqual([0, 301]);
  });

  it('counts an argument with an effect, which the compiler runs before the call', () => {
    const { wgsl, entry } = bothCompute(
      '  for (let i = 0; i < 10; i++) { console.log(bump(a), a * 2.); }',
    );
    expect(both(entry.writtenOperations)).toEqual([10, 41]);
    expect(both(wgsl.operations)).toEqual([10, 41]);
    expect(rows(wgsl).bump).toEqual([10, 20]);
  });
});

describe('the turns of a target', () => {
  it('uses the turns of its own loop before those of the source', () => {
    const source = fragment('  for (let i = 0; i < 40; i++) { a = sin(a); }');
    const { module } = compile(source, { fileName: '/p/a.shade.ts' });
    const longer = (m: ModuleDecl): ModuleDecl => ({
      ...m,
      funcs: m.funcs.map((f) => ({
        ...f,
        body: f.body.map((s) =>
          s.s === 'for' && s.counted !== undefined
            ? { ...s, counted: { ...s.counted, trips: 50 } }
            : s,
        ),
      })),
    });
    const entry = explainModule(module, longer, writtenForms).entries[0]!;
    if (!('loops' in entry.glsl)) throw new Error('no numbers for glsl');
    expect(both(entry.writtenOperations)).toEqual([40, 81]);
    expect(both(entry.glsl.operations)).toEqual([50, 101]);
  });
});

describe('the operations of a recursion', () => {
  const RECURSIVE = `function down(n: i32): f32 {
  if (n < 1) { return 0.; }
  let s = 0.;
  for (let i = 0; i < 40; i++) { s += sin(f32(i)); }
  return s + down(n - 1);
}`;

  it('gives no number as written, and counts the loop of the recursion once', () => {
    const { entry, written, total, wgsl } = report(
      fragment('  a += down(u.n);\n  for (let i = 0; i < 30; i++) { a = a * 2.; }', RECURSIVE),
    );
    expect(written).toEqual([CALLS_ITSELF, CALLS_ITSELF]);
    expect(total![0]).toBe('40+');
    expect(entry.writtenOperations.mathCalls.unknown.map((u) => u.reason)).toEqual([CALLS_ITSELF]);
    expect(wgsl.operations.mathCalls.countedOnce.map((u) => u.reason)).toEqual([RECURSION]);
    expect(rows(wgsl).fs).toEqual([0, 92]);
    if (!('loops' in entry.glsl)) throw new Error('no numbers for glsl');
    expect(both(entry.glsl.operations)).toEqual(['41+', '223+']);
    expect(entry.glsl.operations.mathCalls.countedOnce.map((u) => u.reason)).toEqual([RECURSION]);
  });

  it('gives the entry that reaches no recursion both of its numbers', () => {
    const cost = explained(`${fragment('  a += down(u.n);', RECURSIVE)}
@fragment
export function other(): vec4 { return vec4(sin(u.k)); }
`);
    expect(both(cost.entries[1]!.writtenOperations)).toEqual([1, 0]);
  });
});

describe('the operations that a target cannot give', () => {
  it('gives null and the reason for a number that is too large', () => {
    const { entry, wgsl } = report(
      fragment(
        '  for (let i = 0; i < 2000000000; i++) {\n    for (let j = 0; j < 2000000000; j++) { a = sin(a); }\n  }',
      ),
    );
    expect(both(wgsl.operations)).toEqual([TOO_LARGE, TOO_LARGE]);
    expect(both(entry.writtenOperations)).toEqual([TOO_LARGE, TOO_LARGE]);
  });

  it('gives the numbers as written for a compute entry with no GLSL report', () => {
    const { entries } = explained(`"use typeshade";
declare const xs: storage<f32[], "read_write">;
declare const t: texture_multisampled_2d<f32>;
@compute([64])
export function cs(id: builtin<"global_invocation_id">): void {
  xs[id.x] = sin(f32(id.x)) + textureLoad(t, vec2i(0, 0), 0).x;
}
`);
    expect(entries[0]!.glsl).not.toHaveProperty('operations');
    expect(both(entries[0]!.writtenOperations)).toEqual([1, 1]);
  });

  it('gives the numbers as written for an entry that WGSL refuses', () => {
    const source = fragment('  a = sin(a) * 2.;');
    const { module } = compile(source, { fileName: '/p/a.shade.ts' });
    const glslOnly: ModuleDecl = {
      ...module,
      funcs: module.funcs.map((f) => ({
        ...f,
        params: f.params.map((p) => ({ ...p, builtin: 'frag_coord' })),
      })),
    };
    const entry = explainModule(glslOnly, renderPart, writtenForms).entries[0]!;
    expect(entry.wgsl).toHaveProperty('refused');
    expect(both(entry.writtenOperations)).toEqual([1, 1]);
  });
});
