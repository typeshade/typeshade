import { describe, expect, it } from 'bun:test';
import { uniformityViolations } from './uniformity.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { boolT, f32T, u32T, vec3uT, voidT, type ShaderType } from '../ir/types.js';

const callOf = (fn: string, type: ShaderType = voidT): Expr => ({ op: 'call', type, fn, args: [] });
const onBuiltin = (builtin: string, body: readonly Stmt[]): ModuleDecl => {
  const cond: Expr = {
    op: 'compare',
    type: boolT,
    cop: '>',
    a: { op: 'member', type: u32T, base: { op: 'param', type: vec3uT, name: 'p' }, field: 'x' },
    b: { op: 'lit', type: u32T, value: 4 },
  };
  const cs: FuncDecl = {
    name: 'cs',
    params: [{ name: 'p', type: vec3uT, builtin }],
    ret: voidT,
    body: [{ s: 'if', arms: [{ cond, body }] }],
    stage: 'compute',
  };
  return { consts: [], structs: [], bindings: [], funcs: [cs] };
};
const callStmt = (fn: string, type: ShaderType = voidT): Stmt => ({
  s: 'call',
  expr: callOf(fn, type),
});

describe('the call and builtin tables of the uniformity walk', () => {
  it.each(['workgroupBarrier', 'storageBarrier', 'textureBarrier'])(
    'refuses %s under a non-uniform branch',
    (fn) => {
      expect(uniformityViolations(onBuiltin('local_invocation_id', [callStmt(fn)]))).toHaveLength(
        1,
      );
    },
  );
  it('refuses workgroupUniformLoad under a non-uniform branch', () => {
    expect(
      uniformityViolations(
        onBuiltin('local_invocation_id', [callStmt('workgroupUniformLoad', f32T)]),
      ),
    ).toHaveLength(1);
  });
  it.each(['workgroup_id', 'num_workgroups', 'subgroup_size', 'num_subgroups'])(
    'treats the builtin %s as uniform',
    (builtin) => {
      expect(uniformityViolations(onBuiltin(builtin, [callStmt('workgroupBarrier')]))).toEqual([]);
    },
  );
  it.each(['local_invocation_id', 'global_invocation_id', 'subgroup_invocation_id'])(
    'treats the builtin %s as non-uniform',
    (builtin) => {
      expect(uniformityViolations(onBuiltin(builtin, [callStmt('workgroupBarrier')]))).toHaveLength(
        1,
      );
    },
  );
});
