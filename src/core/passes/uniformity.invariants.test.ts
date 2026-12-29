import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { uniformityViolations, type Uniformity } from './uniformity.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { boolT, f32T, u32T, vec3uT, vec4fT, voidT } from '../ir/types.js';

const refusals = (source: string): string[] => {
  const halves = bothHalves(`"use typeshade"\n${source}`);
  const of = (lines: readonly string[]) =>
    lines.filter((l) => l.includes(TS_CODES.UNIFORMITY)).map((l) => l.replace(/^typeshade /, ''));
  expect(of(halves.editor)).toEqual(of(halves.compiler));
  return of(halves.compiler);
};

const callOf = (fn: string, args: readonly Expr[] = [], type: ShaderType = voidT): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});
const statementOf = (expr: Expr): Stmt => ({ s: 'call', expr });
const BARRIER_CALL = callOf('workgroupBarrier');
const BARRIER: Stmt = statementOf(BARRIER_CALL);
const opaque: Expr = callOf('hostSaysSo', [], boolT);
const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const lidOver4: Expr = {
  op: 'compare',
  type: boolT,
  cop: '>',
  a: { op: 'member', type: u32T, base: { op: 'param', type: vec3uT, name: 'lid' }, field: 'x' },
  b: { op: 'lit', type: u32T, value: 4 },
};
const compute = (body: readonly Stmt[]): FuncDecl => ({
  name: 'cs',
  params: [{ name: 'lid', type: vec3uT, builtin: 'local_invocation_id' }],
  ret: voidT,
  body,
  stage: 'compute',
});
const helper = (name: string, body: readonly Stmt[]): FuncDecl => ({
  name,
  params: [],
  ret: voidT,
  body,
});
const moduleOf = (funcs: readonly FuncDecl[]): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs,
});
const branch = (cond: Expr, body: readonly Stmt[]): Stmt => ({ s: 'if', arms: [{ cond, body }] });

describe('what the walk reports to a pass that acts on it', () => {
  it('gives a call the class of the divergence it comes after, not of the branch it sits in', () => {
    const observe = {
      stmt: new Map<Stmt, Uniformity>(),
      call: new Map<Expr, Uniformity>(),
      slot: new Map<Expr, Uniformity>(),
    };
    uniformityViolations(moduleOf([compute([branch(lidOver4, [{ s: 'return' }]), BARRIER])]), {
      observe,
    });
    expect(observe.call.get(BARRIER_CALL)).toBe('non-uniform');
    expect(observe.stmt.get(BARRIER)).toBe('non-uniform');
  });
});

describe('what a call claims about its value', () => {
  it('claims nothing for a known intrinsic with no argument', () => {
    const election = callOf('subgroupElect', [], boolT);
    const found = uniformityViolations(moduleOf([compute([branch(election, [BARRIER])])]));
    expect(found.map((v) => [v.kind, v.callee])).toEqual([['barrier', 'workgroupBarrier']]);
    expect(found[0]?.cause).toContain('subgroupElect(…)');
  });

  it('joins every argument of a call it has no summary for', () => {
    const fragment: FuncDecl = {
      name: 'fs',
      params: [{ name: 'uv', type: f32T, location: 0 }],
      ret: vec4fT,
      body: [
        branch(callOf('hostSaysSo', [{ op: 'param', type: f32T, name: 'uv' }], boolT), [
          statementOf(callOf('textureSample', [], vec4fT)),
        ]),
      ],
      stage: 'fragment',
    };
    expect(uniformityViolations(moduleOf([fragment])).map((v) => v.kind)).toEqual(['derivative']);
  });

  it('leaves an entry that a helper calls under a branch at its own seed', () => {
    const caller = helper('caller', [branch(opaque, [statementOf(callOf('cs'))])]);
    expect(uniformityViolations(moduleOf([compute([BARRIER]), caller]))).toEqual([]);
  });
});

describe('a subgroup function takes the barrier threshold', () => {
  const sum = statementOf(callOf('subgroupAdd', [lit(1)], f32T));

  it('refuses one under a condition this walk cannot prove uniform', () => {
    const found = uniformityViolations(moduleOf([compute([branch(opaque, [sum])])]));
    expect(found.map((v) => v.kind)).toEqual(['subgroup']);
    expect(found[0]?.cause).toContain('which this compiler cannot prove uniform');
  });

  it('accepts one under a condition on a constant', () => {
    const constant: Expr = { op: 'compare', type: boolT, cop: '>', a: lit(1), b: lit(0) };
    expect(uniformityViolations(moduleOf([compute([branch(constant, [sum])])]))).toEqual([]);
  });
});

describe('a loop condition is checked at the class the loop was entered under', () => {
  it('does not degrade a call in the condition by the condition itself', () => {
    const bound: Expr = {
      op: 'binop',
      type: f32T,
      bop: '+',
      a: callOf('hostSaysSo', [], f32T),
      b: callOf('subgroupAdd', [lit(1)], f32T),
    };
    const loop: Stmt = {
      s: 'for',
      init: { s: 'var', name: 'i', type: f32T, init: lit(0) },
      cond: { op: 'compare', type: boolT, cop: '<', a: lit(0), b: bound },
      update: { s: 'discard' },
      body: [],
    };
    expect(uniformityViolations(moduleOf([compute([loop])]))).toEqual([]);
  });
});

describe('a write through a member joins rather than replaces', () => {
  const COMPUTE = (body: string) => `declare const out: storage<array<f32>, "read_write">
@compute([64, 1, 1]) export function cs(@builtin("local_invocation_id") lid: vec3u): void {
${body}
  out[lid.x] = 1.
}`;

  it('keeps the class of the other lane after a uniform write to one', () => {
    const found = refusals(
      COMPUTE(`  let g: vec2 = vec2(f32(lid.x), 0.)
  g.y = 1.
  if (g.x > 4.) { workgroupBarrier() }`),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('workgroupBarrier() is reached under');
  });

  it('names workgroup memory and its remedy, and a private variable as owned', () => {
    const workgroup = refusals(
      COMPUTE(`  if (tile[0] > 0.5) { workgroupBarrier() }`).replace(
        '@compute',
        'let tile: workgroup<array<f32, 4>>\n@compute',
      ),
    );
    expect(workgroup[0]).toContain('workgroup memory');
    expect(workgroup[0]).toContain('workgroupUniformLoad');
    const owned = refusals(
      COMPUTE(`  if (mine > 0.5) { workgroupBarrier() }`).replace(
        '@compute',
        'let mine: f32 = 1.\n@compute',
      ),
    );
    expect(owned[0]).toContain('a module variable, which each invocation owns');
  });
});

describe('what a helper summary carries to its call site', () => {
  const HEAD = `declare const t: texture_2d<f32>
declare const s: sampler
declare const k: uniform<f32>
class VsOut {
  @builtin("position") pos: vec4
  @location(0) uv: vec2
}
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) } }
let held: vec2 = vec2(0., 0.)
export function hold(uv: vec2): void { held = uv }
let stash: f32 = 0.
`;
  const sampleUnder = (helper: string, condition: string): string => `${HEAD}${helper}
@fragment export function fs(v: VsOut): vec4 {
  if (${condition}) { return textureSample(t, s, held) }
  return vec4(0., 0., 0., 1.)
}`;

  it.each([
    [
      'the condition of a loop its return sits in',
      'export function first(n: f32): f32 { for (let i = 0.; i < n; i += 1.) { return 1. } return 0. }',
      'first(v.uv.x) > 0.5',
      'first(k) > 0.5',
    ],
    [
      'the condition an else is the other side of',
      'export function pick(x: f32, y: f32): f32 { if (x > 0.5) { let a: f32 = 1. } else { return y }\n return 0. }',
      'pick(v.uv.x, k) > 0.5',
      'pick(k, k) > 0.5',
    ],
  ])('keeps a parameter that reaches the result through %s', (_what, helper, taken, left) => {
    const refused = refusals(sampleUnder(helper, taken));
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain('textureSample() is reached');
    expect(refusals(sampleUnder(helper, left))).toEqual([]);
  });

  // Why: Tint of Chromium accepts both, measured on 2026-12-22: a value that the return no longer
  // reads does not reach it.
  it.each([
    [
      'a copy chain that takes it after the return value is read',
      'export function chain(x: f32, y: f32): f32 { let a: f32 = y\n let b: f32 = y\n a = b\n b = x\n return a }',
      'chain(v.uv.x, k) > 0.5',
      'chain(k, v.uv.x) > 0.5',
    ],
    [
      'a local overwritten before the return',
      'export function gate(x: f32, y: f32): f32 { let acc: f32 = x * 2.\n acc = y\n return acc }',
      'gate(v.uv.x, k) > 0.5',
      'gate(k, v.uv.x) > 0.5',
    ],
  ])('drops a parameter that reaches only %s', (_what, helper, taken, refused) => {
    expect(refusals(sampleUnder(helper, taken))).toEqual([]);
    expect(refusals(sampleUnder(helper, refused))).toHaveLength(1);
  });

  it.each([
    ['a local', 'export function peek(): f32 { let a: f32 = stash\n return a }', 'peek()'],
    [
      'a condition the return sits under',
      'export function peek(): f32 { if (stash > 0.5) { return 1. } return 0. }',
      'peek()',
    ],
    [
      'a helper that reads it',
      'export function inner(): f32 { return stash }\nexport function peek(): f32 { return inner() }',
      'peek()',
    ],
  ])('carries a read of a private variable out through %s', (_what, helper, call) => {
    const refused = refusals(sampleUnder(helper, `${call} > 0.25`));
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain('textureSample() is reached');
  });

  it('classifies the result of a derivative as non-uniform even on a uniform operand', () => {
    expect(refusals(sampleUnder('', 'fwidth(k) > 0.5'))).toHaveLength(1);
    expect(refusals(sampleUnder('', 'k > 0.5'))).toEqual([]);
  });

  it('leaves a raw statement alone', () => {
    const raw: Stmt = { s: 'raw', wgsl: 'workgroupBarrier();' };
    expect(uniformityViolations(moduleOf([compute([branch(lidOver4, [raw])])]))).toEqual([]);
  });
});

describe('a switch on a shared value keeps the reason of the flow it sits in', () => {
  it('names the loop that bounds the invocations, not a branch', () => {
    const found = refusals(`declare const out: storage<array<f32>, "read_write">
declare const ku: uniform<u32>
@compute([64, 1, 1]) export function cs(@builtin("local_invocation_id") lid: vec3u): void {
  for (let i = 0; i < lid.x; i++) {
    switch (ku) {
      case 0: { workgroupBarrier(); break }
      default: { break }
    }
  }
  out[lid.x] = 1.
}`);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('is reached in a loop whose condition reads "lid"');
  });
});
