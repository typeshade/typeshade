// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ModuleDecl, Stmt } from '../../core/ir/index.js';
import { eachStmtExpr } from '../../core/ir/visit.js';
import { atomicFallback } from '../../core/passes/atomic-fallback.js';
import { proveKernels } from '../../core/passes/parallel-loop.js';
import { configure } from '../../runtime.js';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';
import { withSharedApi } from './program/session.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const dirs: string[] = [];
afterEach(() => {
  configure({});
});
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const countersOf = (m: ModuleDecl): string[] => {
  const names: string[] = [];
  const walk = (s: Stmt): void => {
    if (s.s === 'for' && s.counted !== undefined) names.push(s.counted.name);
    eachStmtExpr(s, () => {}, walk);
  };
  for (const f of m.funcs) f.body.forEach(walk);
  return names;
};

describe('a loop whose bound a call writes is not counted (Rule 7.5)', () => {
  const loop = (before: string, body: string, bound: string, outside = ''): string =>
    `"use typeshade";\n${outside}export function t(x: f32): f32 {\n  let s = x;\n  ${before}\n` +
    `  for (let j = 0; j < ${bound}; j++) { ${body} s += 1.; }\n  return s;\n}\n`;
  const DEC =
    'let n: i32 = 4;\nfunction less(): void { n -= 1; }\nfunction twice(): void { less(); }\n';

  it.each([
    ['a closure', loop('let n = 4; const h = (): void => { n -= 1; };', 'h();', 'n')],
    ['a function that writes a module variable', loop('', 'less();', 'n', DEC)],
    ['a function that calls that function', loop('', 'twice();', 'n', DEC)],
    [
      'a function whose object parameter has the name of the variable',
      loop(
        'const o = new P();',
        'take(o);',
        'n',
        `${DEC}class P { a: f32 = 0.; }\nfunction take(n: P): void { n.a += 1.; less(); }\n`,
      ),
    ],
    [
      'a function, where the bound reads the variable through a call',
      loop('', 'less();', 'limit()', `${DEC}function limit(): i32 { return n; }\n`),
    ],
    [
      'the body itself, where the bound reads the variable through a call',
      loop('', 'n += -1;', 'limit()', `${DEC}function limit(): i32 { return n; }\n`),
    ],
    [
      'the condition itself',
      loop('let n = 9; const lim = (): i32 => { n -= 1; return n; };', '', 'lim()'),
    ],
  ])('%s', (_label, source) => {
    expect(countersOf(bothTake(source).result.module)).toEqual([]);
  });

  it('a write of an array parameter that hides the name a function in the bound reads is another name', () => {
    const { result } = bothTake(`"use typeshade";
const M: i32 = 4;
function lim(): i32 { return M * 2; }
export function k(M: f32[], v: f32): void { for (let i: i32 = 0; i < lim(); i++) { M[i] = v; } }
`);
    expect(countersOf(result.module)).toEqual(['i']);
  });

  it('a call that writes another name leaves the loop counted', () => {
    const source = loop('let n = 4; let m = 0; const h = (): void => { m += 1; };', 'h();', 'n');
    expect(countersOf(bothTake(source).result.module)).toEqual(['j']);
  });
});

const GROWN = `"use typeshade";
export function more(n: u32): u32[] {
  const out: u32[] = [];
  for (let i: u32 = 0; i < n; i++) {
    let again = true;
    for (let j: i32 = 0; j < 4; j++) {
      const h = (): void => { if (again) { j -= 2; again = false; } };
      h();
      out.push(i);
    }
  }
  return out;
}
export function past(n: u32): u32[] {
  const out: u32[] = [];
  for (let i: u32 = 0; i < n; i++) { out.push(i); }
  for (let k: u32 = 0; k < out.length; k++) {
    const h = (): void => { k += 1; };
    h();
    out[k] = 9;
  }
  return out;
}
`;

type Kernel = (n: number) => ArrayLike<number> | Promise<ArrayLike<number>>;

const typeScriptKernels = (): Record<string, Kernel> => {
  const exports: Record<string, Kernel> = {};
  const js = withSharedApi((api) =>
    api.transpileModule(GROWN, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  new Function('exports', js)(exports);
  return exports;
};

describe('a loop of a kernel function whose counter a closure writes', () => {
  it.each(['more', 'past'])('"%s" gives the array that TypeScript gives', async (name) => {
    configure({ prefer: ['cpu'] });
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-2692-'));
    dirs.push(dir);
    const file = join(dir, 'm.shade.mjs');
    writeFileSync(file, hostFace(GROWN, { fileName: '/app/m.shade.ts', runtime: RUNTIME }).code!);
    const made = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
      string,
      Kernel
    >;
    expect([...Array.from(await made[name]!(3))]).toEqual([
      ...Array.from(await typeScriptKernels()[name]!(3)),
    ]);
  });

  const rows = (step: string): string => `"use typeshade";
export function rows(out: f32[], n: i32): void {
  for (let i: i32 = 0; i < n; i++) {
    for (let j: i32 = 0; j < 4; j++) { ${step} out[i * 4 + j] = f32(i); }
  }
}
`;

  it.each([
    ['a closure', 'const h = (): void => { j += 3; }; h();'],
    ['the body itself', 'j += 3;'],
  ])('is no row of its own when %s moves the inner counter past the row', (_label, step) => {
    const { result, compiler, editor } = bothHalves(rows(step));
    expect(compiler).toEqual([]);
    const warning =
      'typeshade TS8070: This loop runs on the CPU because line 4 writes "out[i * 4 + j]", an ' +
      'element two iterations can share. Write at an index made from "i".';
    expect(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`)).toEqual([warning]);
    expect(editor).toEqual([warning]);
    expect(proveKernels(result.module)[0]!.loops[0]!.ok).toBe(false);
  });

  const OPEN =
    'it is an open loop, a while or a for that is not counted, whose trip count is known only ' +
    'when it ends. A counted for loop runs on the GPU.';
  const HEADER =
    'its header, on line 4, calls a function that writes "c". Make that call before the loop.';

  it.each([
    ['condition', 'let c = n; const lim = (): i32 => { c += 1; return n; };', '0', 'lim()', OPEN],
    ['start', 'let c = 1; const st = (): i32 => { c = 5; return 0; };', 'st()', 'n', HEADER],
  ])(
    'runs on the CPU when a call in its %s writes a variable',
    (_label, before, start, bound, why) => {
      const { result, compiler, editor } = bothHalves(`"use typeshade";
export function k(out: f32[], n: i32): void {
  ${before}
  for (let i: i32 = ${start}; i < ${bound}; i++) { out[i] = f32(c); }
}
`);
      expect(compiler).toEqual([]);
      const said = [`typeshade TS8070: This loop runs on the CPU because ${why}`];
      expect(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`)).toEqual(said);
      expect(editor).toEqual(said);
      expect(proveKernels(result.module)[0]!.loops[0]!.ok).toBe(false);
    },
  );

  it('stays a row of its own when nothing moves the inner counter', () => {
    const { result } = bothTake(rows(''));
    expect(proveKernels(result.module)[0]!.loops[0]!.ok).toBe(true);
  });
});

describe('the atomic fallback counts no trips of a loop whose counter the body writes', () => {
  const source = (step: string): string => `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
@compute([1]) export function main(g: builtin<"global_invocation_id">): void {
  let again = true;
  for (let k = 0; k < 4; k++) { ${step} atomicStoreMax(vis[g.x], vec2u(1, 2)); }
}
`;

  it.each([
    ['a closure', 'const h = (): void => { if (again) { k -= 2; again = false; } }; h();'],
    ['the body itself', 'if (again) { k -= 2; again = false; }'],
  ])('%s', (_label, step) => {
    const made = atomicFallback(bothTake(source(step)).result.module);
    expect('none' in made ? made.none : '').toContain('a loop with no compile-time bound');
  });
});
