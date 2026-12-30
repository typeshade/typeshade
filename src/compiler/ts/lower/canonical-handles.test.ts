// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { startDebugSession } from '../../../debug/session.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { emitGlslModule } from '../../../core/backends/glsl.js';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { CpuTexture } from '../../../core/cpu-texture.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/index.js';
import { f32T, vec2uT, vec4fT, voidT, type ShaderType } from '../../../core/ir/types.js';
import { compileModule } from '../../../core/oracle.js';
import {
  agreesWithJavaScript,
  textureEntry,
  textureKernel,
} from '../../../testing/texture-programs.js';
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

const PICK = 'function pk(): RW { return tex; }\n';

describe('a module texture that a function returns is that texture where a parameter has its name', () => {
  it.each([
    [
      'a texture',
      'out[0] = g(tex2);',
      'function g(tex: RW): f32 { return rd(pk(), 0) * 10. + rd(tex, 0); }',
    ],
    [
      'a number',
      'out[0] = g(2.);',
      'function g(tex: f32): f32 { return rd(pk(), 0) * 10. + tex; }',
    ],
    [
      'through a second name',
      'out[0] = g(tex2);',
      'function g(tex: RW): f32 { const t = pk(); return rd(t, 0) * 10. + rd(tex, 0); }',
    ],
    [
      'in a store',
      'out[0] = g(tex2);',
      'function g(tex: RW): f32 { wr(pk(), 0, 8.); return rd(tex, 0); }',
    ],
    [
      'beside a local of its name',
      'out[0] = g(tex2, tex3);',
      'function g(tex: RW, z: RW): f32 { const t = pk(); { const tex = z; return rd(t, 0) * 10. + rd(tex, 0); } }',
    ],
    [
      'in a method',
      'out[0] = new C(2.).go(tex2);',
      'class C { constructor(public k: f32) {} go(tex: RW): f32 { return rd(pk(), 0) * 10. + rd(tex, 0) * this.k; } }',
    ],
  ])('%s', (_name, main, before) => {
    agreesWithJavaScript(textureEntry(main, PICK + before));
  });

  it('an input of an entry', () => {
    const source = textureEntry('', PICK).replace(
      'main(): void {  }',
      'main(tex: builtin<"global_invocation_id">): void { out[0] = rd(pk(), tex.x); }',
    );
    expect(emitModuleAt(bothTake(source).result.module, 'O0')).toContain('rd(tex, tex_1.x)');
  });

  it('an input of a stage keeps its name, which links it to the stage before, and is refused', () => {
    bothRefuse(
      `"use typeshade";
declare const tex: texture_2d<f32>;
function pk(): texture_2d<f32> { return tex; }
@fragment export function fs(tex: location<0, vec2f>): location<0, vec4> { return textureLoad(pk(), vec2i(tex), 0); }`,
      'TS8099',
      '"tex" is an input of "fs", and it hides the texture "tex" that "pk" returns. Give the input another name.',
    );
  });

  it.each([
    ['an object', 'mk(2.).t', 'mk'],
    ['a const of an object', 'm.t', 'mk'],
  ])('and so is one that hides the texture in %s that a function returns', (_name, read, giver) => {
    bothRefuse(
      `"use typeshade";
declare const tex: texture_2d<f32>;
interface S { t: texture_2d<f32>; k: f32; }
function mk(v: f32): S { return { t: tex, k: v }; }
@fragment export function fs(tex: location<0, vec2f>): vec4f { ${read === 'm.t' ? 'const m = mk(2.); ' : ''}return textureLoad(${read}, vec2i(tex), 0); }`,
      'TS8099',
      `"tex" is an input of "fs", and it hides the texture "tex" that "${giver}" returns. Give the input another name.`,
    );
  });

  it('and an input of an entry gives way to the texture in an object', () => {
    const source = textureEntry('', 'function mk(v: f32): S { return { t: tex, k: v }; }').replace(
      'main(): void {  }',
      'main(tex: builtin<"global_invocation_id">): void { const m = mk(2.); out[0] = rd(m.t, tex.x) * m.k; }',
    );
    expect(emitModuleAt(bothTake(source).result.module, 'O0')).toContain('rd(tex, tex_1.x)');
  });

  it('and a kernel function and an input of a stage keep the names that the host gives', () => {
    const { module } = bothTake(`"use typeshade";
declare const tex: texture_2d<f32>;
function pk(): texture_2d<f32> { return tex; }
export function f(tex: array<f32>): void { tex[0] = textureLoad(pk(), vec2i(0, 0), 0).x; }
@fragment export function fs(tex: location<0, vec2f>): location<0, vec4> { return vec4(tex, 0., 1.); }
declare const out: storage<array<f32>>;
@compute([1]) export function cs(): void { out[0] = textureLoad(pk(), vec2i(0, 0), 0).x; }`).result;
    const nameOf = (fn: string): string | undefined =>
      module.funcs.find((f) => f.name === fn)!.params[0]!.name;
    expect(['f', 'fs'].map(nameOf)).toEqual(['tex', 'tex']);
  });

  it('and the debugger shows the parameter under the name that the author wrote', () => {
    const { module } = bothTake(`"use typeshade";
declare const w: storage<array<f32>>;
declare const tex: texture_storage_2d<"r32float", "read_write">;
function pk(): texture_storage_2d<"r32float", "read_write"> { return tex; }
function g(tex: f32): f32 { textureStore(pk(), vec2u(0, 0), vec4(tex)); return tex; }
export function f(out: array<f32>): void { out[0] = g(4.); }`).result;
    expect(module.funcs.find((f) => f.name === 'g')!.params[0]!.name).toBe('tex_1');
    const session = startDebugSession(module, 'f', [[1, 2]]);
    session.stepIn();
    const { fnName, locals } = session.pause!.frames[0]!;
    expect([fnName, locals.get('tex'), locals.has('tex_1')]).toEqual(['g', 4, false]);
  });
});

describe('a function that gives a texture and is written below the function that calls it', () => {
  it('runs where it stores through a second name', () => {
    agreesWithJavaScript(
      textureKernel(
        'out[0] = first(a);',
        `function first(z: RW): f32 { return rd(put(z), 0); }
function put(z: RW): RW { const q = z; textureStore(q, vec2u(0, 0), vec4(4.)); return z; }`,
      ),
    );
  });
});

describe('names of textures that a loop exchanges', () => {
  it.each([
    [
      'one after the other',
      'let p = a; let q = a; for (let i: u32 = 0; i < 3; i++) { wr(q, 1, rd(p, 0) + f32(i)); q = p; p = b; } out[0] = rd(a, 1) + rd(b, 1);',
    ],
    [
      'an object of a list',
      'const l: array<S, 2> = [{ t: a, k: 1. }, { t: a, k: 2. }]; l[1] = { t: b, k: 3. }; out[0] = rd(l[1].t, 0) * l[1].k;',
    ],
    ['in the header', 'let i: u32 = 0; for (let p = a; i < 3; p = b) { out[0] += rd(p, 0); i++; }'],
    [
      'in the header, declared above it',
      'let p = a; let i: u32 = 0; for (; i < 3; p = a) { out[0] += rd(p, 0); i++; }',
    ],
    [
      'through a name that only gives its texture on',
      'let p = a; if (xs[1] > 0.) { p = b; } let q = p; if (xs[0] < 0.) { q = a; } out[0] = rd(q, 0);',
    ],
    [
      'where nothing reads the list, and its index stores',
      'const l: array<RW, 2> = [a, a]; l[u32(wr(b, 0, 1.))] = b; out[0] = rd(b, 0);',
    ],
  ])('each hold their own: %s', (_name, body) => {
    agreesWithJavaScript(textureKernel(body));
  });
});

describe('a name that is given again', () => {
  it.each([
    ['its own value, from a function', 'let a = tex; a = pick(a); out[0] = rd(a, 0);'],
    ['twice the same function', 'let a = tex; a = pick(a); a = pick(a); out[0] = rd(a, 0);'],
    ['itself, through another name', 'let a = tex; const c = a; a = c; out[0] = rd(a, 0);'],
    ['its own value, from a list', 'let a = tex; const l = [a]; a = l[0]; out[0] = rd(a, 0);'],
    [
      'the value of another name of the same texture',
      'let a = tex; let b = tex; [a, b] = [b, a]; out[0] = rd(a, 0) + rd(b, 1);',
    ],
    [
      'either element of a list of one texture that has no name',
      'out[0] = rd(array<RW, 2>(tex, tex)[u32(out[1])], 0);',
    ],
    [
      'either element of a list of one texture',
      'const l = [tex, tex]; out[0] = rd(l[u32(out[1])], 0);',
    ],
  ])('%s, names one texture', (_name, main) => {
    agreesWithJavaScript(textureEntry(main, 'function pick(a: RW): RW { return a; }'));
  });

  it('is resolved in one step for each name of a long chain', () => {
    const links = Array.from({ length: 200 }, (_, i) => {
      const [to, from] = [`a${String(i + 1)}`, `a${String(i)}`];
      return `let ${to} = ${from}; ${to} = ${from};`;
    });
    const source = textureEntry(`const a0 = tex; ${links.join(' ')} out[0] = rd(a200, 0);`);
    expect(emitModuleAt(bothTake(source).result.module, 'O0')).toContain('out[0] = rd(tex, 0u);');
  });
});

describe('an object or a list of textures that changes after it is made', () => {
  it.each([
    [
      'in a function that it is given to',
      'const s: S = { t: a, k: 1. }; st(s); out[0] = rd(s.t, 0);',
      'function st(s: S): void { s.k = 2.; }',
    ],
    [
      'to another texture, in a function that it is given to',
      'const s: S = { t: a, k: 1. }; st(s, b); out[0] = rd(s.t, 0);',
      'function st(s: S, z: RW): void { s.t = z; }',
    ],
    [
      'in an inner function',
      'const s: S = { t: a, k: 1. }; const f = (): void => { s.t = b; }; f(); out[0] = rd(s.t, 0);',
      '',
    ],
    [
      'an element, in a function that it is given to',
      'const l: array<RW, 2> = [a, a]; st(l, b); out[0] = rd(l[0], 0);',
      'function st(l: array<RW, 2>, z: RW): void { l[0] = z; }',
    ],
    ['through fill', 'const l: array<RW, 2> = [a, a]; l.fill(b); out[0] = rd(l[1], 0);', ''],
    [
      'and is read by a function',
      'const s: S = { t: a, k: 6. }; ld(s); out[0] = rd(a, 0);',
      'function ld(s: S): void { wr(s.t, 0, s.k); }',
    ],
  ])('%s', (_name, body, before) => {
    agreesWithJavaScript(textureKernel(body, before));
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
    canonicalHandles(funcs, { structs: m.structs }, () => {});
    return funcs[0]!.body;
  };

  it('keeps a name that a loop header gives, and one in a body with raw text', () => {
    const no: Expr = { op: 'lit', type: { kind: 'scalar', scalar: 'bool' }, value: false };
    const update: Stmt = {
      s: 'assign',
      target: ref('q'),
      expr: { op: 'param', type: STORAGE, name: 't' },
    };
    const counter: Stmt = {
      s: 'var',
      name: 'i',
      type: f32T,
      init: load({ op: 'param', type: STORAGE, name: 't' }),
    };
    const inHeader = handBuilt([
      { s: 'for', init: secondName, cond: no, update, body: [store(ref('q'), 1)] },
    ]);
    expect(canonical(inHeader)[0]).toMatchObject({ s: 'for', init: { s: 'let', name: 'q' } });
    const above = handBuilt([
      { s: 'var', name: 'q', type: STORAGE },
      { s: 'for', init: counter, cond: no, update, body: [] },
    ]);
    const unread = above.funcs.map((f) => ({ ...f, body: f.body.filter((s) => s.s !== 'call') }));
    expect(canonical({ ...above, funcs: unread })[0]).toMatchObject({ s: 'var', name: 'q' });
    const raw = handBuilt([secondName, { s: 'raw', wgsl: 'q;' }]);
    expect(canonical(raw)).toEqual(raw.funcs[0]!.body);
  });

  it('does not resolve a name that takes an element past the end of a list', () => {
    const list: ShaderType = { kind: 'array', elem: STORAGE, size: 1 };
    const given: Expr = { op: 'param', type: STORAGE, name: 't' };
    const past: Expr = {
      op: 'index',
      type: STORAGE,
      base: { op: 'varref', type: list, name: 'l' },
      idx: { op: 'lit', type: { kind: 'scalar', scalar: 'u32' }, value: 5 },
    };
    const body = canonical(
      handBuilt([
        { s: 'let', name: 'l', expr: { op: 'construct', type: list, args: [given] } },
        { s: 'var', name: 'q', type: STORAGE, init: given },
        { s: 'assign', target: ref('q'), expr: past },
      ]),
    );
    expect(body.find((s) => s.s === 'call')).toMatchObject({
      expr: { args: [{ name: 'q' }, {}, {}] },
    });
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
