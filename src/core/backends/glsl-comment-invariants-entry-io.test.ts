import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from './glsl.js';
import { keepBranches } from '../testing/keep-branches.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { keepVars } from '../testing/keep-vars.js';
import { f32T, u32T, vec2fT, vec4fT } from '../ir/index.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt, StructDecl } from '../ir/index.js';

const lit = (value: number, type: ShaderType = f32T): Expr => ({ op: 'lit', type, value });
const structT = (name: string): ShaderType => ({ kind: 'struct', name }) as ShaderType;
const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
const param = (name: string, type: ShaderType): Expr => ({ op: 'param', type, name });
const member = (base: Expr, field: string, type: ShaderType): Expr => ({
  op: 'member',
  type,
  base,
  field,
});
const build = (type: ShaderType, args: Expr[]): Expr => ({ op: 'construct', type, args });
const ret = (expr: Expr): Stmt => ({ s: 'return', expr });

const IN: StructDecl = {
  name: 'In',
  fields: [
    { name: 'uv', type: vec2fT, location: 0 },
    { name: 'w', type: f32T, location: 1 },
  ],
};
const OUT: StructDecl = {
  name: 'Out',
  fields: [
    { name: 'pos', type: vec4fT, builtin: 'position' },
    { name: 'uv', type: vec2fT, location: 0 },
  ],
};
const emit = (funcs: FuncDecl[], stage: 'vertex' | 'fragment', structs = [IN, OUT]): string => {
  const m: ModuleDecl = { consts: [], structs, bindings: [], funcs };
  return keepBranches(keepVars(keepHelpers(() => emitGlslModule(m, stage))))();
};
const fragment = (name: string, body: Stmt[], extra: Partial<FuncDecl> = {}): FuncDecl => ({
  name,
  attrs: ['@fragment'],
  params: [{ name: 'i', type: structT('In') }],
  ret: vec4fT,
  retAttr: '@location(0)',
  body,
  ...extra,
});

describe('a struct input is substituted away only when every use reads one of its fields', () => {
  const w = (base: Expr): Expr => member(base, 'w', f32T);
  const color = (base: Expr): Expr => build(vec4fT, [w(base), lit(0), lit(0), lit(1)]);
  it('keeps the gather of a struct input whose field is written', () => {
    const write: Stmt = { s: 'assign', target: w(param('i', structT('In'))), expr: lit(2) };
    const text = emit([fragment('fs', [write, ret(color(param('i', structT('In'))))])], 'fragment');
    expect(text).toContain('In i;');
    expect(text).toContain('i.w = 2.0;');
  });
  it('substitutes the field reads of a struct input read through param or varref nodes', () => {
    for (const base of [param('i', structT('In')), ref('i', structT('In'))]) {
      const text = emit([fragment('fs', [ret(color(base))])], 'fragment');
      expect(text).not.toContain('In i;');
      expect(text).toContain('_ret = vec4(w, 0.0, 0.0, 1.0);');
    }
  });
});

describe('the gather local of an entry param is minted around every name in scope', () => {
  const vertex = (body: Stmt[], inputs: FuncDecl['params']): FuncDecl => ({
    name: 'vs',
    stage: 'vertex',
    params: inputs,
    ret: structT('Out'),
    body,
  });
  const seg: StructDecl = {
    name: 'Out',
    fields: [
      { name: 'pos', type: vec4fT, builtin: 'position' },
      { name: 'seg_id', type: u32T, location: 0 },
    ],
  };
  const segParam = { name: 'seg_id', type: u32T, builtin: 'instance_index' };
  const exit = (read: Expr): Stmt =>
    ret(
      build(structT('Out'), [build(vec4fT, [read, lit(0), lit(0), lit(1)]), ref('seg_id', u32T)]),
    );
  it('renames the param in a body that reads it through varref nodes', () => {
    const toFloat = (e: Expr): Expr => ({ op: 'call', type: f32T, fn: 'f32', args: [e] });
    const text = emit([vertex([exit(toFloat(ref('seg_id', u32T)))], [segParam])], 'vertex', [seg]);
    expect(text).toContain('uint seg_id_in = (uint(gl_InstanceID) + typeshade_first_instance);');
    expect(text).toContain('gl_Position = vec4(float(seg_id_in), 0.0, 0.0, 1.0);');
  });
  it('keeps a body local named like a scatter target off the merged main()', () => {
    const local: Stmt = {
      s: 'var',
      name: 'uv',
      type: vec2fT,
      init: build(vec2fT, [lit(1), lit(2)]),
    };
    const body = [
      local,
      ret(
        build(structT('Out'), [build(vec4fT, [lit(0), lit(0), lit(0), lit(1)]), ref('uv', vec2fT)]),
      ),
    ];
    const text = emit([vertex(body, [])], 'vertex');
    expect(text).toContain('Out vs_impl() {');
  });
});

describe('the stage of an entry is read from its structured field first', () => {
  it('spells a fragment entry that carries no attrs as a fragment', () => {
    const body: Stmt[] = [ret(build(vec4fT, [lit(0), lit(0), lit(0), lit(1)]))];
    const entry: FuncDecl = {
      name: 'fs',
      stage: 'fragment',
      params: [{ name: 'uv', type: vec2fT, location: 0 }],
      ret: vec4fT,
      retAttr: '@location(0)',
      body,
    };
    const text = emit([entry], 'fragment');
    expect(text).toContain('in vec2 uv;');
    expect(text).not.toContain('a_uv');
  });
});

describe('@invariant steadies gl_Position only', () => {
  const entry: FuncDecl = {
    name: 'vs',
    stage: 'vertex',
    params: [],
    ret: structT('Out'),
    body: [
      ret(
        build(structT('Out'), [
          build(vec4fT, [lit(0), lit(0), lit(0), lit(1)]),
          build(vec2fT, [lit(0), lit(0)]),
        ]),
      ),
    ],
  };
  const out = (uvAttr: string): StructDecl => ({
    name: 'Out',
    fields: [
      { name: 'pos', type: vec4fT, builtin: 'position' },
      { name: 'uv', type: vec2fT, location: 0, attr: uvAttr },
    ],
  });
  it('ignores the attribute on a field that is not the position', () => {
    expect(emit([entry], 'vertex', [out('@location(0) @invariant')])).not.toContain('invariant');
  });
  it('writes it for a bare position return that carries it', () => {
    const bare: FuncDecl = {
      name: 'vs',
      stage: 'vertex',
      params: [],
      ret: vec4fT,
      retAttr: '@builtin(position) @invariant',
      body: [ret(build(vec4fT, [lit(0), lit(0), lit(0), lit(1)]))],
    };
    expect(emit([bare], 'vertex')).toContain('invariant gl_Position;');
  });
});

describe('the scatter of a constructed return is direct only while no argument reads a varying it writes', () => {
  const entry = (read: Expr): FuncDecl => ({
    name: 'vs',
    stage: 'vertex',
    params: [],
    ret: structT('Out'),
    body: [ret(build(structT('Out'), [build(vec4fT, [lit(0), lit(0), lit(0), lit(1)]), read]))],
  });
  it('writes each field straight to its varying when no argument reads one', () => {
    const text = emit([entry(build(vec2fT, [lit(1), lit(2)]))], 'vertex');
    expect(text).toContain('gl_Position = vec4(0.0, 0.0, 0.0, 1.0);\n  uv = vec2(1.0, 2.0);');
    expect(text).not.toContain('_out');
  });
  it('builds the struct first when an argument reads a varying the scatter writes', () => {
    const text = emit([entry(ref('uv', vec2fT))], 'vertex');
    expect(text).toContain('Out _out = Out(vec4(0.0, 0.0, 0.0, 1.0), uv);');
    expect(text).toContain('uv = _out.uv;');
  });
});

describe('a bare vertex output is refused, a bare fragment output is not', () => {
  const bare = (stage: 'vertex' | 'fragment', type: ShaderType): FuncDecl => ({
    name: 'e',
    stage,
    params: [],
    ret: type,
    retAttr: '@location(0)',
    body: [ret(build(type, type === vec2fT ? [lit(0), lit(0)] : [lit(0), lit(0), lit(0), lit(1)]))],
  });
  it('fails closed on a vertex output that GLSL could not link by name', () => {
    expect(() => emit([bare('vertex', vec2fT)], 'vertex')).toThrow(/bare non-struct vertex output/);
  });
  it('spells a fragment output as a draw buffer', () => {
    expect(emit([bare('fragment', vec4fT)], 'fragment')).toContain(
      'layout(location = 0) out vec4 _ret;',
    );
  });
});
