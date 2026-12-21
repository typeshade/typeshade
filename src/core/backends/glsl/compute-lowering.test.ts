import { describe, expect, it } from 'bun:test';
import { lowerComputeToFragment } from './compute-lowering.js';
import { f32T, u32T, vec3uT, vec4uT, voidT } from '../../ir/index.js';
import type { Expr, ModuleDecl, ShaderType, Stmt } from '../../ir/index.js';

const runtime = (elem: ShaderType): ShaderType => ({ kind: 'array', elem }) as ShaderType;
const gid: Expr = { op: 'param', type: vec3uT, name: 'gid' };
const gidX: Expr = { op: 'member', type: u32T, base: gid, field: 'x' };
const outAt: Expr = {
  op: 'index',
  type: u32T,
  base: { op: 'varref', type: runtime(u32T), name: 'out' },
  idx: gidX,
};
const one: Expr = { op: 'lit', type: u32T, value: 1 };
const store: Stmt = { s: 'assign', target: outAt, expr: one };
const accumulate: Stmt = { s: 'assignOp', target: outAt, bop: '+', expr: one };

const kernel = (body: Stmt[]): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [
    {
      group: 0,
      binding: 0,
      name: 'out',
      space: 'storage',
      access: 'read_write',
      type: runtime(u32T),
    },
    { group: 0, binding: 1, name: 'u_count', space: 'uniform', type: vec4uT },
  ],
  funcs: [
    {
      name: 'k',
      stage: 'compute',
      workgroupSize: 64,
      params: [{ name: 'gid', type: vec3uT, builtin: 'global_invocation_id' }],
      ret: voidT,
      body,
    },
  ],
});

const refusal = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return (e as Error).message;
  }
  return '';
};

const compoundSentence =
  "glsl-es300 compute-emul: output write 'out[…]' is a compound assignment, which reads the output; a read of the output is not supported yet in the fragment form of a compute entry";

describe('lowerComputeToFragment and a compound write to the output', () => {
  it('refuses a compound write alone with a sentence that names the compound write', () => {
    expect(refusal(() => lowerComputeToFragment(kernel([accumulate])))).toBe(compoundSentence);
  });
  it('refuses a plain write followed by a compound write', () => {
    expect(refusal(() => lowerComputeToFragment(kernel([store, accumulate])))).toBe(
      compoundSentence,
    );
  });
  it('still lowers one plain write', () => {
    const lowered = lowerComputeToFragment(kernel([store]));
    expect(lowered.bindings.map((b) => b.name)).toEqual(['u_count']);
    expect(lowered.funcs[0]!.body[0]!.s).toBe('return');
  });
  it('does not touch a compound write to another target', () => {
    const local: Stmt = {
      s: 'assignOp',
      target: { op: 'varref', type: f32T, name: 'acc' },
      bop: '+',
      expr: { op: 'lit', type: f32T, value: 1 },
    };
    const lowered = lowerComputeToFragment(kernel([local, store]));
    expect(lowered.funcs[0]!.body.map((s) => s.s)).toEqual(['assignOp', 'return']);
  });
  const throughMember: Expr = { op: 'member', type: u32T, base: outAt, field: 'x' };
  const accumulateMember: Stmt = { s: 'assignOp', target: throughMember, bop: '+', expr: one };
  it('refuses a compound write through a member alone', () => {
    expect(refusal(() => lowerComputeToFragment(kernel([accumulateMember])))).toBe(
      compoundSentence,
    );
  });
  it('refuses a compound write through a member beside a plain write', () => {
    expect(refusal(() => lowerComputeToFragment(kernel([store, accumulateMember])))).toBe(
      compoundSentence,
    );
  });
  it('refuses a compound write nested in an if', () => {
    const nested: Stmt = {
      s: 'if',
      arms: [{ cond: { op: 'lit', type: u32T, value: 1 }, body: [accumulateMember] }],
    };
    expect(refusal(() => lowerComputeToFragment(kernel([store, nested])))).toBe(compoundSentence);
  });
});

describe('lowerComputeToFragment and the name of the fragment position parameter', () => {
  const positionOf = (m: ModuleDecl): string =>
    m.funcs[0]!.params.find((p) => p.builtin === 'position')!.name;
  const localNamed = (name: string): Stmt => ({
    s: 'let',
    name,
    expr: { op: 'lit', type: f32T, value: 1 },
  });
  it('names it typeshade_frag_pos when no declaration of the module has that name', () => {
    expect(positionOf(lowerComputeToFragment(kernel([store])))).toBe('typeshade_frag_pos');
  });
  it('names it afresh when a local of the entry has that name', () => {
    const lowered = lowerComputeToFragment(kernel([localNamed('typeshade_frag_pos'), store]));
    expect(positionOf(lowered)).toBe('typeshade_frag_pos0');
  });
  it('names it afresh when the name and its first fresh spelling are both declared', () => {
    const lowered = lowerComputeToFragment(
      kernel([localNamed('typeshade_frag_pos'), localNamed('typeshade_frag_pos0'), store]),
    );
    expect(positionOf(lowered)).toBe('typeshade_frag_pos1');
  });
});
