// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { startDebugSession } from '../../../debug/session.js';
import { bothTake } from '../../../testing/both-halves.js';
import { emitGlslModule } from '../../../core/backends/glsl.js';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { CpuTexture } from '../../../core/cpu-texture.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/index.js';
import { f32T, vec2uT, vec4fT, voidT, type ShaderType } from '../../../core/ir/types.js';
import { compileModule } from '../../../core/oracle.js';
import { canonicalHandles } from './canonical-handles.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';

const LOOK = `function look(t: texture_2d<f32>, p: vec2i): vec4 {
  let a = vec4(0.);
  for (let i = 0; i < 9; i++) { a += textureLoad(t, p + i, 0); if (a.x > 5.) { break; } }
  return a;
}`;

const fragment = (body: string): string => `"use typeshade";
declare const tex: texture_2d<f32>;
declare const tex2: texture_2d<f32>;
${LOOK}
function pick(t: texture_2d<f32>): texture_2d<f32> { return t; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { ${body} }`;

const LEVELS = ['O0', 'O1', 'O2'] as const;

describe('a second name of a texture is the texture it names, in every target', () => {
  it.each([
    ['const', 'const t = tex; return look(t, vec2i(p.xy));'],
    ['let', 'let t = tex; return look(t, vec2i(p.xy));'],
    ['a second name of a second name', 'const q = tex; const t = q; return look(t, vec2i(p.xy));'],
    [
      'given after its declaration',
      'let t: texture_2d<f32>; t = tex; return look(t, vec2i(p.xy));',
    ],
    [
      'given the same texture again',
      'let t = tex; if (p.x > 2.) { t = tex; } return look(t, vec2i(p.xy));',
    ],
    ['an element of a list', 'const [t, u] = [tex, tex2]; return look(t, vec2i(p.xy));'],
    ['returned by a function', 'const t = pick(tex); return look(t, vec2i(p.xy));'],
    [
      'read by an inner function',
      'const t = tex; const read = (q: vec2i): vec4 => look(t, q); return read(vec2i(p.xy));',
    ],
    [
      'a name that hides another',
      'const tex2 = tex; { const t = tex2; return look(t, vec2i(p.xy)); }',
    ],
  ])('%s', (_name, body) => {
    const { module } = bothTake(fragment(body)).result;
    const glsl = emitGlslModule(module, 'fragment');
    for (const level of LEVELS) {
      const wgsl = emitModuleAt(module, level);
      for (const text of [wgsl.split('fn fs(')[1]!, glsl.split('void main(')[1]!]) {
        const entry = text.split('\n}\n')[0]!;
        expect(entry).toMatch(/\b(look|fs_read)\(tex, /);
        expect(entry).not.toMatch(/texture_2d|sampler2D| = tex2?;/);
      }
    }
  });

  it('leaves out a function that returns a texture, which no target declares', () => {
    const { module } = bothTake(fragment('return look(pick(tex), vec2i(p.xy));')).result;
    for (const level of LEVELS) expect(emitModuleAt(module, level)).not.toContain('fn pick');
  });
});

describe('the debugger', () => {
  it('shows a second name of a texture under the name that the author wrote', () => {
    const { module } = bothTake(`"use typeshade";
export function f(out: array<f32>, t: texture_storage_2d<"r32float", "read_write">): void {
  const q = t;
  for (let i: u32 = 0; i < out.length; i++) { textureStore(q, vec2u(i % 1, i / 1), vec4(2.)); }
}`).result;
    const session = startDebugSession(module, 'f', [
      [1, 2],
      new CpuTexture(2, 1, 'r32float') as never,
    ]);
    session.stepOver();
    const { locals } = session.pause!.frames[0]!;
    expect([...locals.keys()]).toEqual(['out', 't', 'q']);
    expect(locals.get('q')).toBe(locals.get('t'));
  });
});

const STORAGE: ShaderType = {
  kind: 'storage-texture',
  dim: '2d',
  format: 'r32float',
  access: 'read_write',
};
const ref = (name: string): Expr => ({ op: 'varref', type: STORAGE, name });
const call = (type: ShaderType, fn: string, ...args: Expr[]): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});
const at: Expr = {
  op: 'construct',
  type: vec2uT,
  args: [0, 0].map((value) => ({ op: 'lit', type: { kind: 'scalar', scalar: 'u32' }, value })),
};
const load = (t: Expr): Expr => ({
  op: 'member',
  type: f32T,
  base: call(vec4fT, 'textureLoad', t, at),
  field: 'x',
});
const store = (t: Expr, value: number): Stmt => ({
  s: 'call',
  expr: call(voidT, 'textureStore', t, at, {
    op: 'construct',
    type: vec4fT,
    args: [{ op: 'lit', type: f32T, value }],
  }),
});

const handBuilt = (names: readonly Stmt[]): ModuleDecl => {
  const f: FuncDecl = {
    name: 'f',
    params: ['t', 'u'].map((name) => ({ name, type: STORAGE })),
    ret: f32T,
    body: [
      ...names,
      { s: 'let', name: 'a', expr: load({ op: 'param', type: STORAGE, name: 't' }) },
      store(ref('q'), 7),
      { s: 'let', name: 'b', expr: load({ op: 'param', type: STORAGE, name: 't' }) },
      {
        s: 'return',
        expr: {
          op: 'binop',
          type: f32T,
          bop: '-',
          a: { op: 'varref', type: f32T, name: 'b' },
          b: { op: 'varref', type: f32T, name: 'a' },
        },
      },
    ],
  };
  return { consts: [], structs: [], bindings: [], funcs: [f] };
};

const filled = (value: number): CpuTexture => {
  const t = new CpuTexture(1, 1, 'r32float');
  t.store([0, 0], [value, 0, 0, 1]);
  return t;
};

describe('a module that no front end made', () => {
  const secondName: Stmt = { s: 'let', name: 'q', expr: { op: 'param', type: STORAGE, name: 't' } };

  const canonical = (m: ModuleDecl): readonly Stmt[] => {
    const funcs = m.funcs.map((f) => ({ ...f }));
    canonicalHandles(funcs, m.structs, () => {});
    return funcs[0]!.body;
  };

  it('keeps a name that a loop header gives, and one in a body with raw text', () => {
    const no: Expr = { op: 'lit', type: { kind: 'scalar', scalar: 'bool' }, value: false };
    const update: Stmt = {
      s: 'assign',
      target: ref('q'),
      expr: { op: 'param', type: STORAGE, name: 't' },
    };
    const inHeader = handBuilt([
      { s: 'for', init: secondName, cond: no, update, body: [store(ref('q'), 1)] },
    ]);
    expect(canonical(inHeader)[0]).toMatchObject({ s: 'for', init: { s: 'let', name: 'q' } });
    const raw = handBuilt([secondName, { s: 'raw', wgsl: 'q;' }]);
    expect(canonical(raw)).toEqual(raw.funcs[0]!.body);
  });

  it.each(['O1', 'O2'] as const)('declares no second name of a texture at %s', (level) => {
    expect(emitModuleAt(handBuilt([secondName]), level)).not.toMatch(/let q|\(q,/);
  });

  it.each(LEVELS)('reads the texture again after a store through a second name at %s', (level) => {
    const m = optimizeAt(handBuilt([secondName]), level);
    expect(compileModule(m).fns['f']!(filled(3) as never, filled(5) as never)).toBe(4);
  });

  it.each(LEVELS)('reads each texture again after a store through a chosen name at %s', (level) => {
    const chosen: Stmt[] = [
      { s: 'var', name: 'q', type: STORAGE, init: { op: 'param', type: STORAGE, name: 'u' } },
      { s: 'assign', target: ref('q'), expr: { op: 'param', type: STORAGE, name: 't' } },
    ];
    const m = optimizeAt(handBuilt(chosen), level);
    expect(compileModule(m).fns['f']!(filled(3) as never, filled(5) as never)).toBe(4);
  });
});
