import { describe, expect, it } from 'bun:test';
import { ScriptTarget } from 'typescript/ast';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../oracle.js';
import { optimizeAt, type OptLevel } from '../opt/optimize.js';
import { withSharedApi } from '../../../compiler/ts/program/session.js';

const OBJECT = `class S {
  n: u32;
  f: f32;
  add(k: u32): void { this.n += k; }
  reset(): void { this.n = 0; }
  take(k: u32): u32 { this.n += k; return this.n; }
  total(): u32 { return this.n; }
}
declare const cfg: uniform<u32>;
declare const st: storage<array<u32>, "read_write">;
let mine: u32 = 0;
export function bump(): void { mine = mine + 1; }
function set(a: S, k: u32): void { a.n = k; }
function setIf(a: S, k: u32): void { if (k > 2) { a.n = 1; } }
function setIfMemory(a: S): void { if (st[0] > 2) { a.n = 1; } }
function fromMemory(a: S): void { a.n = st[0]; }
function fromVariable(a: S): void { a.n = mine; }
function nested(a: S, k: u32): void { set(a, k); }
function reads(a: S, k: u32): u32 { return a.n + k; }
function returnsFirst(a: S, k: u32): void { if (k > 2) { return; } a.n = 1; }
function returnsInLoop(a: S, k: u32): void {
  for (let i: u32 = 0; i < 4; i++) { if (i > k) { return; } a.n += 1; }
}
function breaksInLoop(a: S, k: u32): void {
  for (let i: u32 = 0; i < 4; i++) { if (i > k) { break; } a.n += 1; }
}
function picks(a: S, k: u32): void { switch (k) { case 1: { a.n = 1; break; } default: { } } }
function writesOther(a: S, b: S, k: u32): void { a.n = b.n; b.n = k; }
function writesEarly(a: S, k: u32): void { let t: u32 = 1; a.n = t; t = k; st[1] = t; }
function branchesApart(a: S): void { if (mine > 2) { st[2] = 0; } a.n = 1; }
function branchesLater(a: S): void { a.n = 1; if (st[0] > 2) { st[1] = 0; } }
function returnsLater(a: S, k: u32): void { a.n = 1; if (k > 2) { return; } st[1] = 0; }
`;

const entry = (body: string): string => `"use typeshade";
${OBJECT}@compute([4]) export function main(id: builtin<"global_invocation_id">): void {
  const a: S = { n: 0, f: 0. };
  const b: S = { n: 0, f: 0. };
  ${body}
}`;

const BARRIER = 'if (a.n > 1) { workgroupBarrier(); }';
const ID = '"id" (@builtin(global_invocation_id))';
const MEMORY = 'which reads memory the invocations share';
const VARIABLE = 'which reads a module variable, which each invocation owns';

function barrierSays(body: string): string[] {
  const { compiler, editor } = bothHalves(entry(body));
  const said = compiler.filter((d) => d.startsWith('typeshade TS8052'));
  expect(compiler).toEqual(said);
  expect(editor.filter((d) => d.startsWith('typeshade TS8052'))).toEqual(said);
  return said;
}

// Why: Tint of Chromium refuses each program of REFUSED and accepts each of TAKEN, measured on
// 2026-12-22 on the WGSL that `emitModuleAt` writes at O0.
const REFUSED: readonly (readonly [string, string, string])[] = [
  ['a method that adds a non-uniform value', 'a.add(id.x);', ID],
  ['a function that sets one', 'set(a, id.x);', ID],
  ['a function that sets a field under one', 'setIf(a, id.x);', ID],
  ['a function that calls another', 'nested(a, id.x);', ID],
  ['a function that reads storage', 'fromMemory(a);', `fromMemory(…), ${MEMORY}`],
  ['a function that branches on storage', 'setIfMemory(a);', `setIfMemory(…), ${MEMORY}`],
  ['a function that reads a module variable', 'fromVariable(a);', `fromVariable(…), ${VARIABLE}`],
  ['a function that returns before the write', 'returnsFirst(a, id.x);', ID],
  ['a function that returns from a loop', 'returnsInLoop(a, id.x);', ID],
  ['a function that breaks a loop', 'breaksInLoop(a, id.x);', ID],
  ['a function that writes in a switch', 'picks(a, id.x);', ID],
  ['the object that takes the value', 'writesOther(b, a, id.x);', ID],
  ['a closure that writes the object', 'const g = () => { a.n = id.x; }; g();', '"id"'],
  ['a closure that calls a method', 'const g = (k: u32) => { a.add(k); }; g(id.x);', ID],
  ['a call on the right of &&', 'if (id.x > 1 && a.take(1) > 1) { st[0] = 1; }', ID],
  ['a call under a non-uniform branch', 'if (id.x > 1) { a.add(1); }', ID],
  ['a field that a later call resets', 'a.add(id.x); a.reset();', ID],
  ['an earlier trip of a loop', `for (let i: u32 = 0; i < 4; i++) { ${BARRIER} a.add(id.x); }`, ID],
];

const TAKEN: readonly (readonly [string, string])[] = [
  ['a method that adds a constant', 'a.add(1);'],
  ['a method that adds a uniform', 'a.add(cfg);'],
  ['a function that sets a uniform', 'set(a, cfg);'],
  ['a function that sets a field under a uniform', 'setIf(a, cfg);'],
  ['a function that calls another with a uniform', 'nested(a, cfg);'],
  ['a function that writes the value to another object', 'writesOther(a, b, id.x);'],
  ['a function that reads the value after the write', 'writesEarly(a, id.x);'],
  ['a function that branches on memory apart from the write', 'branchesApart(a);'],
  ['a function that branches on memory after the write', 'branchesLater(a);'],
  ['a function that returns after the write', 'returnsLater(a, id.x);'],
  ['a closure that writes a uniform', 'const g = () => { a.n = cfg; }; g();'],
  ['a loop whose condition calls and writes', 'while (a.take(1) < 4) { st[0] = 1; }'],
  ['a loop whose body calls', 'while (a.total() < 5) { a.add(1); }'],
  ['a closure that writes the result of a call', 'const g = () => { a.n = reads(b, cfg); }; g();'],
  ['a function that only reads the object', 'const q = reads(a, id.x);'],
  ['an earlier trip of a loop', `for (let i: u32 = 0; i < 4; i++) { ${BARRIER} a.add(1); }`],
];

describe('a barrier under an object that a call writes (issue 2584)', () => {
  it.each(REFUSED)('refuses %s', (_label, body, cause) => {
    const said = barrierSays(`${body} ${BARRIER}`);
    expect(said.length).toBeGreaterThan(0);
    for (const d of said) expect(d).toContain(cause);
  });

  it('takes a barrier in a function that no entry calls, after a write of a constant', () => {
    const uncalled = `function idle(a: S): void { a.n = 1; if (a.n > 2) { return; } workgroupBarrier(); }`;
    const { compiler, editor } = bothHalves(`${entry('a.n = 1;')}\n${uncalled}`);
    expect(compiler).toEqual([]);
    expect(editor).toEqual([]);
  });

  it.each(TAKEN)('takes %s', (_label, body) => {
    expect(barrierSays(`${body} ${BARRIER}`)).toEqual([]);
  });
});

const POINTERS = `"use typeshade";
class P { n: u32; m: u32; k: u32; take(x: u32): u32 { this.n += x; return 1; } }
declare const cfg: uniform<u32>;
declare const shared: uniform<P>;
declare const st: storage<array<u32>, "read_write">;
function sum(o: P): u32 {
  let t: u32 = 0;
  for (let i: u32 = 0; i < 4; i += 1) { if (t > o.m) { return t; } t += o.k * i; }
  return t;
}
function mid(o: P, x: u32): u32 { if (x > 1) { st[0] = sum(o); } return o.n; }
function outer(o: P, x: u32): u32 { return mid(o, x); }
function local(x: u32): u32 { const q: P = { n: cfg, m: 0, k: 1 }; q.n = 2; if (x > 1) { st[0] = sum(q); } return q.n; }
function global(x: u32): u32 { if (x > 1) { st[0] = sum(shared); } return shared.n; }
function make(k: u32): P { return { n: k, m: 0, k: 1 }; }
function drops(k: u32): u32 { if (k > 1) { drops(k - 1); } return 1; }
function takes(o: P, x: u32): void { o.m = o.take(x); }
function plain(): u32 { return cfg; }
function first(o: P): void { o.n = 1; if (o.m > 1) { workgroupBarrier(); } }
`;

const pointers = (body: string): string => `${POINTERS}@compute([4])
export function main(id: builtin<"global_invocation_id">): void {
  const a: P = { n: cfg, m: 0, k: cfg };
  const b: P = { n: cfg, m: 0, k: cfg };
  a.n = cfg;
  ${body}
}`;

const breaksOn = (value: string): string =>
  pointers(
    `for (let i: u32 = 0; i < 3; i += 1) { if (${value} > 2) { break; } workgroupBarrier(); }`,
  );

// Why: each verdict is Tint's, in Chrome for Testing 159 on 2026-12-22. An object that a call only
// reads is a pointer where the call hands it a place, and Tint taints what a pointer names.
describe('a barrier after a call that only reads an object (issue 2584)', () => {
  it.each([
    ['a place', breaksOn('mid(a, id.x)')],
    ['a place through a second helper', breaksOn('outer(a, id.x)')],
    ['a uniform', breaksOn('mid(shared, id.x)')],
    ['a local of the helper', breaksOn('local(id.x)')],
    ['the result of a recursion that drops its own result', breaksOn('drops(cfg)')],
  ])('refuses %s', (_label, source) => {
    const { compiler, editor } = bothHalves(source);
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('TS8052');
    expect(editor).toEqual(compiler);
  });

  it.each([
    ['the result of a call', breaksOn('mid(make(cfg), id.x)')],
    ['a literal', breaksOn('mid({ n: cfg, m: 0, k: 1 }, id.x)')],
    ['the result of a call through a second helper', breaksOn('outer(make(cfg), id.x)')],
    ['a uniform that the helper names', breaksOn('global(id.x)')],
    [
      'an object whose field takes the result of its own method',
      pointers('takes(a, id.x); if (a.k > 1) { workgroupBarrier(); }'),
    ],
    [
      'the same in a closure',
      pointers(
        'const h = () => { a.m = a.take(id.x); if (a.k > 1) { workgroupBarrier(); } }; h();',
      ),
    ],
    ['a parameter that is not proven uniform', pointers('a.m = plain(); first(a);')],
    [
      'a captured object that takes the result of a call',
      pointers('const h = () => { a.n = sum(b); if (a.k > 1) { workgroupBarrier(); } }; h();'),
    ],
  ])('takes %s', (_label, source) => {
    const { compiler, editor } = bothHalves(source);
    expect(compiler).toEqual([]);
    expect(editor).toEqual([]);
  });
});

const LOOK = `class Look {
  height: f32;
  foam: f32;
  sum(): f32 {
    let t: f32 = 0.;
    for (let i: f32 = 0.; i < 4.; i += 1.) { if (t > this.foam) { return t; } t += this.height * i; }
    return t;
  }
  constructor(h: f32, f: f32) { this.height = h; this.foam = f; }
}
function slope(p: Look): f32 {
  if (p.height > 0.6) { return 0.; }
  p.height = p.height * 2.;
  return dpdx(p.height + 1.) + p.height;
}
function lift(p: Look, x: f32): void { p.height = x; }
function change(x: f32): f32 { return dpdx(x); }
let seen: f32 = 0.;
function readsUnder(p: Look): f32 { if (seen > 0.6) { seen = p.sum(); } return p.height; }
function even(k: f32): f32 { if (k > 1.) { return odd(k - 1.); } return seen; }
function odd(k: f32): f32 { if (k > 1.) { return even(k - 1.); } return 1.; }
function across(p: VsOut): f32 { return p.uv.x; }
`;

const fragment = (body: string): string => `"use typeshade";
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
${LOOK}@fragment export function fs(v: VsOut): vec4 { ${body} }`;

const LATER = 'const d = dpdx(v.uv.y); return vec4(d, v.uv.x, 0., 1.);';

const DERIVATIVES: readonly (readonly [string, string, string])[] = [
  [
    'a branch on a field of a parameter that the function writes',
    'const l = new Look(v.uv.x, 1.); return vec4(slope(l), l.height, 0., 1.);',
    'fn slope(',
  ],
  [
    'a branch on a field that a call wrote',
    `const l = new Look(0., 1.); lift(l, v.uv.x); if (l.height > 0.6) { return vec4(0.); } ${LATER}`,
    'fn fs(',
  ],
  [
    'a branch on a helper that returns a derivative of a constant',
    `if (change(1.5) > 0.25) { return vec4(0.); } ${LATER}`,
    'fn fs(',
  ],
  [
    'a branch on a helper that takes the whole stage input',
    `if (across(v) > 0.6) { return vec4(0.); } ${LATER}`,
    'fn fs(',
  ],
  [
    'a branch on a helper that reads its object by pointer under a non-uniform branch',
    `const l = new Look(0.5, 1.); l.foam = 2.; if (readsUnder(l) > 0.6) { return vec4(0.); } ${LATER}`,
    'fn fs(',
  ],
  ['a branch on a recursive helper', `if (odd(1.) > 1.5) { return vec4(0.); } ${LATER}`, 'fn fs('],
];

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

describe('a derivative under a value that Tint calls non-uniform is moved (issue 2584)', () => {
  it.each(DERIVATIVES)('%s', (_label, body, where) => {
    const { result } = bothTake(fragment(body));
    const text = result.wgsl!.slice(result.wgsl!.indexOf(where));
    expect(text.indexOf('let hoist_d_')).toBeGreaterThan(0);
    expect(text.indexOf('let hoist_d_')).toBeLessThan(text.indexOf('return'));
  });

  it.each(DERIVATIVES)('%s: the value of TypeScript at O0, O1 and O2', (_label, body) => {
    const { result } = bothTake(fragment(body));
    const { outputText } = withSharedApi((api) =>
      api.transpileModule(`${LOOK}function fs(v) { ${body} }`, {
        compilerOptions: { target: ScriptTarget.ES2022 },
      }),
    );
    const fs = new Function('vec4', 'dpdx', `${outputText}\nreturn fs;`)(
      (...c: number[]) => (c.length === 1 ? [c[0], c[0], c[0], c[0]] : c),
      () => 0,
    ) as (v: unknown) => unknown;
    for (const uv of [
      [0.25, 0.5],
      [0.75, 0.5],
    ])
      for (const level of LEVELS) {
        const cpu = compileModule(optimizeAt(result.module, level), {
          gpuStubs: true,
          precision: 'f32',
        });
        const value: unknown = cpu.fns['fs']!({ pos: [0, 0, 0, 1], uv });
        expect(value).toEqual(fs({ uv: { x: uv[0], y: uv[1] } }));
      }
  });
});

describe('a derivative whose operand calls a recursive helper (issue 2584)', () => {
  it.each(['fact(g) > 1.', 'v.uv.y > 0.5'])('is refused under %s, and nothing throws', (cond) => {
    const { compiler, editor } = bothHalves(`"use typeshade";
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) }; }
declare const g: uniform<f32>;
function fact(k: f32): f32 { if (k > 1.) { return k * fact(k - 1.); } return 1.; }
@fragment export function fs(v: VsOut): vec4 {
  let r = 0.;
  if (${cond}) { r = dpdx(fact(g) * v.uv.y); }
  return vec4(r);
}`);
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('depends on a value the compiler cannot recompute there');
    expect(editor).toEqual(compiler);
  });
});
