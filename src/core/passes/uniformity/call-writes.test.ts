import { describe, expect, it } from 'bun:test';
import ts from 'typescript';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../oracle.js';
import { optimizeAt, type OptLevel } from '../opt/optimize.js';

const OBJECT = `class S {
  n: u32;
  f: f32;
  add(k: u32): void { this.n += k; }
  reset(): void { this.n = 0; }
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
`;

const entry = (body: string): string => `"use typeshade";
${OBJECT}@compute([4]) export function main(id: builtin<"global_invocation_id">): void {
  const a: S = { n: 0, f: 0. };
  ${body}
}`;

const BARRIER = 'if (a.n > 1) { workgroupBarrier(); }';
const ID = '"id" (@builtin(global_invocation_id))';
const MEMORY = 'which reads memory the invocations share';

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
  ['a function that reads a module variable', 'fromVariable(a);', `fromVariable(…), ${MEMORY}`],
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
  ['a function that only reads the object', 'const q = reads(a, id.x);'],
  ['an earlier trip of a loop', `for (let i: u32 = 0; i < 4; i++) { ${BARRIER} a.add(1); }`],
];

describe('a barrier under an object that a call writes (issue 2584)', () => {
  it.each(REFUSED)('refuses %s', (_label, body, cause) => {
    const said = barrierSays(`${body} ${BARRIER}`);
    expect(said.length).toBeGreaterThan(0);
    for (const d of said) expect(d).toContain(cause);
  });

  it.each(TAKEN)('takes %s', (_label, body) => {
    expect(barrierSays(`${body} ${BARRIER}`)).toEqual([]);
  });
});

const LOOK = `class Look {
  height: f32;
  foam: f32;
  constructor(h: f32, f: f32) { this.height = h; this.foam = f; }
}
function slope(p: Look): f32 {
  if (p.height > 0.6) { return 0.; }
  p.height = p.height * 2.;
  return dpdx(p.height + 1.) + p.height;
}
function lift(p: Look, x: f32): void { p.height = x; }
function change(x: f32): f32 { return dpdx(x); }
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
    const { outputText } = ts.transpileModule(`${LOOK}function fs(v) { ${body} }`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    });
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
