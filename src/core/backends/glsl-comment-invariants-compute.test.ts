import { describe, expect, it } from 'bun:test';
import {
  emitGlslEntries,
  emitGlslFragment,
  emitGlslModule,
  emitGlslStages,
  lowerComputeToFragment,
} from './glsl.js';
import { boolT, f32T, u32T, vec3uT, vec4uT, voidT } from '../ir/index.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';

const runtime = (elem: ShaderType): ShaderType => ({ kind: 'array', elem }) as ShaderType;
const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
const gid: Expr = { op: 'param', type: vec3uT, name: 'gid' };
const component = (field: string): Expr => ({ op: 'member', type: u32T, base: gid, field });
const at = (base: Expr, idx: Expr, type: ShaderType): Expr => ({ op: 'index', type, base, idx });
const feat = at(ref('feat_data', runtime(f32T)), component('x'), f32T);
const guard: Stmt = {
  s: 'if',
  arms: [
    {
      cond: {
        op: 'compare',
        type: boolT,
        cop: '>=',
        a: component('x'),
        b: { op: 'member', type: u32T, base: ref('u_count', vec4uT), field: 'x' },
      },
      body: [{ s: 'return' }],
    },
  ],
};
const write = (idx: Expr): Stmt => ({
  s: 'assign',
  target: at(ref('out_color', runtime(u32T)), idx, u32T),
  expr: { op: 'call', type: u32T, fn: 'bitcastU32', args: [feat] },
});
const kernel = (body: Stmt[], extra: Partial<FuncDecl> = {}): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [
    {
      group: 0,
      binding: 0,
      name: 'feat_data',
      space: 'storage',
      access: 'read',
      type: runtime(f32T),
    },
    {
      group: 0,
      binding: 1,
      name: 'out_color',
      space: 'storage',
      access: 'read_write',
      type: runtime(u32T),
    },
    { group: 0, binding: 2, name: 'u_count', space: 'uniform', type: vec4uT },
  ],
  funcs: [
    {
      name: 'paint',
      stage: 'compute',
      workgroupSize: 64,
      params: [{ name: 'gid', type: vec3uT, builtin: 'global_invocation_id' }],
      ret: voidT,
      body,
      ...extra,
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

describe('a gather-only compute entry becomes a fragment entry that writes one u32', () => {
  const entry = lowerComputeToFragment(kernel([guard, write(component('x'))], { portable: true }))
    .funcs[0]!;
  it('moves the structured stage with the attrs and drops what only a compute entry has', () => {
    expect(entry.stage).toBe('fragment');
    expect(entry.attrs).toEqual(['@fragment']);
    expect(entry.workgroupSize).toBeUndefined();
    expect(entry.portable).toBeUndefined();
  });
  it('drops the workgroup shape of a kernel that declares one', () => {
    const shaped = kernel([guard, write(component('x'))], { workgroupShape: [8, 2, 1] });
    expect(lowerComputeToFragment(shaped).funcs[0]!.workgroupShape).toBeUndefined();
  });
  it('replaces the invocation id by the fragment position and returns a u32 at location 0', () => {
    expect(entry.params).toEqual([
      { name: 'typeshade_frag_pos', type: expect.anything(), builtin: 'position' },
    ]);
    expect(entry.ret).toEqual(u32T);
    expect(entry.retAttr).toBe('@location(0)');
  });
  it('removes the output binding and keeps the rest', () => {
    const names = lowerComputeToFragment(kernel([guard, write(component('x'))])).bindings.map(
      (b) => b.name,
    );
    expect(names).toEqual(['feat_data', 'u_count']);
  });
  it('spells the invocation index as x + y * width, from the floor of the fragment position', () => {
    const text = emitGlslModule(kernel([guard, write(component('x'))]), 'fragment', {
      emulateCompute: true,
    });
    expect(text).toContain(
      '_f2u(floor(typeshade_frag_pos.x)) + (_f2u(floor(typeshade_frag_pos.y)) * u_count.y)',
    );
    expect(text).toContain('discard;');
  });
});

describe('a compute kernel that is not gather-only is refused', () => {
  it('refuses a use of the invocation id other than .x', () => {
    const readsY: Stmt = {
      s: 'assign',
      target: at(ref('out_color', runtime(u32T)), component('x'), u32T),
      expr: component('y'),
    };
    const wholeId: Stmt = { ...readsY, expr: { op: 'member', type: u32T, base: gid, field: 'z' } };
    for (const body of [[readsY], [wholeId]]) {
      expect(refusal(() => lowerComputeToFragment(kernel(body)))).toContain("used other than '.x'");
    }
    const bare: Stmt = { ...readsY, expr: { op: 'call', type: u32T, fn: 'u32', args: [gid] } };
    expect(refusal(() => lowerComputeToFragment(kernel([bare])))).toContain("used other than '.x'");
  });
  it('refuses a kernel that writes the output twice or not at all', () => {
    const twice = kernel([write(component('x')), write(component('x'))]);
    expect(refusal(() => lowerComputeToFragment(twice))).toContain(
      'expected exactly ONE output write',
    );
    expect(refusal(() => lowerComputeToFragment(kernel([guard])))).toContain(
      'expected exactly ONE output write',
    );
  });
  it('reports every violation of a portable kernel as one SD0111', () => {
    const portable = kernel([write(component('y'))], { portable: true });
    let code: string | undefined;
    try {
      lowerComputeToFragment(portable);
    } catch (e) {
      code = (e as { code?: string }).code;
    }
    expect(code).toBe('SD0111');
  });
  it('joins the violations of a portable kernel with a semicolon', () => {
    const body = [write(component('y')), write(component('z'))];
    const message = refusal(() => lowerComputeToFragment(kernel(body, { portable: true })));
    expect(message).toContain('; ');
  });
});

describe('a portable kernel takes the fragment lowering from every entry point', () => {
  const portable = kernel([guard, write(component('x'))], { portable: true });
  const bare = 'uniform uvec4 u_count;';
  it('lowers it in emitGlslModule, emitGlslFragment, emitGlslStages and emitGlslEntries', () => {
    expect(emitGlslModule(portable, 'fragment')).toContain(bare);
    expect(emitGlslFragment(portable, 'fragment', { entryPoints: true }).source).toContain(bare);
    expect(emitGlslStages(portable).fragment).toContain(bare);
    expect(emitGlslEntries(portable, [{ stage: 'fragment' }]).programs[0]).toContain(bare);
  });
  it('leaves an undeclared compute kernel to the capability gate', () => {
    const undeclared = kernel([guard, write(component('x'))]);
    expect(refusal(() => emitGlslModule(undeclared, 'fragment'))).toContain('compute');
  });
});
