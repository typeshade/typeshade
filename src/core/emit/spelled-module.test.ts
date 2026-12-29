// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { mangle } from '../../emit-prod.js';
import { bothTake } from '../../testing/both-halves.js';
import { emitGlslFragment, emitGlslStages } from '../backends/glsl.js';
import { lowerForGlsl } from '../backends/glsl/lowering.js';
import { emitFragment, emitFuncs, emitModule, emitModuleAt, lowerWgsl } from '../backends/wgsl.js';
import { isMade, markMade } from '../ir/made.js';
import type { Expr, FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { f32T } from '../ir/types.js';
import { atomicFallback } from '../passes/atomic-fallback.js';
import { restructureCalls } from '../passes/restructure-calls.js';
import { reflect } from '../reflect.js';
import type { TargetSpellings } from '../spelling-plan.js';
import { renameMadeFunctions } from './spelled-module.js';

const ENTRY_PARAM = `"use typeshade";
interface V { pos: builtin<"position">; shade: location<0, f32>; }
@vertex export function vs(df64_narrow: location<0, f64>): V {
  return { pos: vec4(f32(df64_narrow), 0., 0., 1.), shade: 1. };
}
@fragment export function fs(shade: location<0, f32>): location<0, vec4> {
  const y = f64(shade);
  return vec4(f32(y * y));
}`;

const MODULE_VAR = `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
let P_new_into: P;
export function h(x: f32): f32 {
  P_new_into = new P();
  return P_new_into.a + x;
}`;

const MODULE_CONST = `"use typeshade";
const df64_add: f32 = 2;
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a + a) * df64_add;
}`;

const BINDING = `"use typeshade";
declare const df64_add: uniform<f32>;
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a + a) * df64_add;
}`;

const LOCAL = `"use typeshade";
class P { a: f32 = 1; }
let g: P;
export function h(x: f32): f32 {
  let P_new_into = x;
  if (x > 0) { P_new_into += 1; }
  g = new P();
  return g.a + P_new_into;
}`;

const STRUCT = `"use typeshade";
interface df64_add { v: f32; }
declare const u: uniform<df64_add>;
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a + a) * u.v;
}`;

const OVERRIDE = `"use typeshade";
declare const df64_add: override<f32>;
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a + a) * df64_add;
}`;

const AUTHOR_FUNCTION = `"use typeshade";
class P { a: f32 = 1; }
let g: P;
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
export function bump_private(q: f32): f32 {
  let y = q;
  for (let k = 0; k < 3; k++) { if (y > 2) { return y; } y += 1; }
  return y;
}
export function h(x: f32): f32 {
  g = new P();
  let own = new P();
  return bump(g) + bump(own) + bump_private(x);
}`;

const TWO_MADE = `"use typeshade";
let tr: f32 = 0;
class Hs { mk(z: f32): (a: f32) => f32 { return tr > 5 ? (a: f32): f32 => a + z : (a: f32): f32 => a - z; } }
export function t(x: f32): f32 { const hs = new Hs(); return hs.mk(1)(x); }
export function u(x: f32): f32 { return new Hs().mk(1)(x); }`;

const GUARD = `"use typeshade";
const _fp64: f32 = 2;
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a * a) + _fp64;
}
@fragment export function fs(_fp64: location<0, f32>): location<0, vec4> {
  return vec4(h(_fp64));
}`;

const CLEAN = `"use typeshade";
function h(v: f64): f64 { return v * v; }
@fragment export function fs(a: location<0, f32>): location<0, vec4> {
  return vec4(f32(h(f64(a))));
}`;

const wgslTexts = (source: string): Record<string, string> => {
  const { result } = bothTake(source);
  const m = result.module;
  return {
    compile: result.wgsl!,
    module: emitModule(m),
    O0: emitModuleAt(m, 'O0'),
    O1: emitModuleAt(m, 'O1'),
    O2: emitModuleAt(m, 'O2'),
    fragment: emitFragment(m, { entryPoints: true }).source,
  };
};

const everyText = (source: string): Record<string, string> => {
  const { module, glsl } = bothTake(source).result;
  return {
    ...wgslTexts(source),
    glsl: glsl!.library ?? glsl!.fragment!,
    glslFragment: emitGlslFragment(module).source,
  };
};

const WGSL_DECLARATION =
  /^(?:@\w+(?:\([^)]*\))? )*(?:fn|const|override|struct|var(?:<[^>]*>)?) (\w+)/gm;

const GLSL_DECLARATION =
  /^(?:layout\([^)]*\) )?(?:(?:uniform|const|flat|smooth|in|out|highp|mediump|lowp) )*\w+ (\w+)(?=\s*[(=;[])/gm;

const declaredTwice = (text: string): string[] => {
  const pattern = /^fn /m.test(text) ? WGSL_DECLARATION : GLSL_DECLARATION;
  const all = [...text.matchAll(pattern)].map((x) => x[1]!);
  return all.filter((n, i) => all.indexOf(n) !== i);
};

describe('a function that a pass makes gives way to a name of the module', () => {
  it('keeps the name of a WGSL entry parameter, which reflect() reports', () => {
    for (const [path, text] of Object.entries(wgslTexts(ENTRY_PARAM))) {
      expect(text, path).toContain('@location(0) df64_narrow: vec2<f32>');
      expect(text, path).toContain('fn df64_narrow_(');
      expect(text, path).toContain('df64_narrow_(df64_narrow)');
    }
    const entries = reflect(bothTake(ENTRY_PARAM).result.module).entries;
    expect(entries[0]!.io.inputs[0]!.emitted).toBe('df64_narrow');
  });

  it('keeps the name of a GLSL entry input', () => {
    const { glsl } = bothTake(ENTRY_PARAM).result;
    expect(glsl!.vertex).toContain('vec2 df64_narrow = a_df64_narrow;');
    expect(glsl!.vertex).toContain('df64_narrow_(df64_narrow)');
    expect(glsl!.fragment).toContain('float df64_narrow_(vec2 a)');
  });

  it.each([
    ['a module variable', MODULE_VAR, 'P_new_into'],
    ['a module constant', MODULE_CONST, 'df64_add'],
    ['a binding', BINDING, 'df64_add'],
    ['a struct', STRUCT, 'df64_add'],
    ['an override', OVERRIDE, 'df64_add'],
  ])('keeps the name of %s', (_, source, name) => {
    for (const [path, text] of Object.entries(everyText(source))) {
      if (!path.startsWith('glsl') || name === 'df64_add')
        expect(text, path).toContain(`${name}_(`);
      expect(declaredTwice(text), path).toEqual([]);
    }
  });

  it('reports the name of a binding that a made function had', () => {
    expect(reflect(bothTake(BINDING).result.module).bindGroups[0]!.entries[0]!.emitted).toBe(
      'df64_add',
    );
  });

  it('keeps the name of a local', () => {
    for (const [path, text] of Object.entries(everyText(LOCAL))) {
      if (path.startsWith('glsl')) expect(text, path).toContain('float P_new_into =');
      else {
        expect(text, path).toContain('var P_new_into: f32');
        expect(text, path).toContain('fn P_new_into_(');
        expect(text, path).toContain('P_new_into_(&g)');
      }
      expect(declaredTwice(text), path).toEqual([]);
    }
  });

  it('reports the new name in the declarations of a fragment, and keeps it in emitFuncs', () => {
    const fragment = emitFragment(bothTake(MODULE_CONST).result.module);
    expect(fragment.declares.functions).toContain('df64_add_');
    expect(fragment.declares.functions).not.toContain('df64_add');
    const funcs = emitFuncs(bothTake(ENTRY_PARAM).result.module.funcs);
    expect(funcs).toContain('fn df64_narrow_(');
  });

  it('does not give a copy it makes the name of a function of the author', () => {
    for (const [path, text] of Object.entries(wgslTexts(AUTHOR_FUNCTION))) {
      expect(text, path).toContain('fn bump_private(q: f32)');
      expect(declaredTwice(text), path).toEqual([]);
    }
  });

  it('does not give a copy it makes the name of an arrow function of the method (#3186)', () => {
    for (const [path, text] of Object.entries(wgslTexts(TWO_MADE))) {
      expect(text, path).toContain('fn Hs_mk_value(z: f32, a: f32)');
      expect(declaredTwice(text), path).toEqual([]);
    }
  });

  it('leaves the name of the guard binding to the writer, and reports it', () => {
    const { result } = bothTake(GUARD);
    for (const [path, text] of Object.entries(wgslTexts(GUARD))) {
      expect(text, path).toContain('var _fp64: texture_2d<f32>;');
      expect(text, path).toContain('@location(0) _fp64_1: f32');
      expect(declaredTwice(text), path).toEqual([]);
    }
    expect(emitGlslFragment(result.module).source).toContain('uniform highp sampler2D _fp64;');
    expect(reflect(result.module).entries[0]!.io.inputs[0]!.emitted).toBe('_fp64_1');
  });

  it('returns the module itself when nothing clashes', () => {
    const lowered = lowerWgsl(bothTake(CLEAN).result.module, 'O2');
    for (const target of ['wgsl', 'glsl'] as const) {
      expect(renameMadeFunctions(lowered, undefined, target, 'declarations')).toBe(lowered);
      expect(renameMadeFunctions(lowered, undefined, target, 'declarations and callers')).toBe(
        lowered,
      );
    }
  });
});

const PLAN_CONSTANT = `"use typeshade";
const df64_add: f32 = 2;
function max(a: f32, b: f32): f32 { return a; }
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a + a) * df64_add + max(x, 1.);
}`;

const PLAN_VARIABLE = `"use typeshade";
let filter: f32 = 1.;
const df64_add: f32 = 2;
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a + a) * df64_add + filter;
}`;

const PLAN_COPY = `"use typeshade";
class P { a: f32 = 1; }
let P_new_into: P;
function max(a: f32, b: f32): f32 { return a; }
export function h(x: f32): f32 {
  P_new_into = new P();
  return max(P_new_into.a, x);
}`;

const DROPPED = (name: 'local' | 'parameter') => `"use typeshade";
class P { a: f32 = 1; }
let g: P;
function bump(p: P): f32 {
  for (let k = 0; k < 3; k++) { if (p.a > 9) { return p.a; } p.a = p.a * 2 + 1; }
  return p.a;
}
function bump_private(q: f32): f32 { return q * 3; }
function twice(q: f32): f32 { return bump_private(q); }
${
  name === 'local'
    ? `function use(q: f32): f32 {
  g = new P();
  let own = new P();
  let bump_private = q;
  if (q > 0) { bump_private += 1; }
  return bump(g) + bump(own) + twice(bump_private);
}`
    : `function use(bump_private: f32): f32 {
  g = new P();
  let own = new P();
  return bump(g) + bump(own) + twice(bump_private);
}`
}
@fragment export function fs(shade: location<0, f32>): location<0, vec4> {
  return vec4(use(shade));
}`;

const MANGLED = `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; c: f32 = 3; d: f32 = 4; }
function one(x: f32): f32 { let s = x; for (let k = 0; k < 3; k++) { if (s > 2) { return s; } s += 1; } return s; }
function two(x: f32): f32 { let s = x; for (let k = 0; k < 5; k++) { if (s > 7) { return s; } s += 2; } return s; }
@fragment export function fs(x: location<0, f32>): location<0, vec4> {
  const p = new P();
  const wide = f64(x);
  return vec4(one(p.a) + two(p.b) + p.c + p.d + f32(wide * wide));
}`;

const GUARD_FUNCTION = `"use typeshade";
function _fp64(v: f32): f32 { let s = v; for (let k = 0; k < 3; k++) { if (s > 2) { return s; } s += 1; } return s; }
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a * a) + _fp64(x);
}`;

const GUARD_LOCAL = `"use typeshade";
function k(_fp64: f32): f32 { return _fp64 + 1; }
export function h(x: f32): f32 {
  let _fp64 = x;
  _fp64 += k(x);
  const a = f64(x);
  return f32(a * a) + _fp64;
}`;

const GUARD_FIELD = `"use typeshade";
class P { _fp64: f32 = 2; }
export function h(x: f32): f32 {
  const a = f64(x);
  return f32(a * a) + new P()._fp64;
}`;

const NO_DOUBLE = `"use typeshade";
const _fp64: f32 = 2;
export function h(x: f32): f32 {
  return x + _fp64;
}`;

const PRODUCT_ENTRY = `"use typeshade";
function df64_add(q: f32): f32 { return q * 3; }
function twice(q: f32): f32 { return df64_add(q); }
interface V { pos: builtin<"position">; df64_add: location<0, f32> }
@vertex export function vs(x: location<0, f32>): V { return { pos: vec4(x), df64_add: x }; }
@fragment export function fs(v: V): location<0, vec4> {
  const a = f64(v.df64_add);
  return vec4(f32(a + a) + twice(v.df64_add));
}`;

const hiddenCalls = (text: string): string[] =>
  text.split(/^(?=\S[^\n]*\()/m).flatMap((block) => {
    const bound = block.matchAll(/\b(?:let|var|float|int|uint|vec[234]|P) (\w+)\b(?!\()|(\w+): /g);
    return [...bound]
      .map((x) => x[1] ?? x[2]!)
      .filter((name) => new RegExp(`(?<!fn |float |void )\\b${name}\\(`).test(block));
  });

describe('a rename that the spelling plan makes does not stop on a made function', () => {
  it.each([
    ['a constant', PLAN_CONSTANT, 'df64_add'],
    ['a module variable', PLAN_VARIABLE, 'df64_add'],
    ['a pointer copy', PLAN_COPY, 'P_new_into'],
  ])('writes %s beside a renamed declaration', (_, source, name) => {
    for (const [path, text] of Object.entries(everyText(source))) {
      if (!path.startsWith('glsl') || name === 'df64_add')
        expect(text, path).toContain(`${name}_(`);
      expect(declaredTwice(text), path).toEqual([]);
    }
  });
});

describe('a copy that takes the name of a dropped function of the author', () => {
  it.each(['local', 'parameter'] as const)('leaves the %s that has the name', (kind) => {
    const texts = everyText(DROPPED(kind));
    for (const [path, text] of Object.entries(texts)) expect(hiddenCalls(text), path).toEqual([]);
    expect(texts['O2']).toContain('fn bump_private_(');
    expect(texts['O2']).toMatch(/bump_private\b(?!_)/);
    expect(texts['O0']).toContain('fn bump_private(q: f32)');
  });
});

describe('a function of the author that mangle() renamed is not a made function', () => {
  it('keeps each name that the renames map gives', () => {
    bothTake(MANGLED);
    const { module } = bothTake(MANGLED).result;
    for (const emit of [
      (renames: Map<string, string>) => emitModule(module, { plugins: [mangle({ renames })] }),
      (renames: Map<string, string>) => {
        const out = emitGlslStages(module, { plugins: [mangle({ renames })] });
        return `${out.vertex}${out.fragment}`;
      },
    ]) {
      const renames = new Map<string, string>();
      const text = emit(renames);
      for (const name of ['one', 'two'])
        expect(text).toMatch(new RegExp(`(fn|float) ${renames.get(name)!}\\(`));
    }
  });
});

describe('a made function whose name only a dropped function and a renamed field had', () => {
  it('keeps the name', () => {
    const glsl = bothTake(PRODUCT_ENTRY).result.glsl!.fragment!;
    expect(glsl).toContain('in float df64_add_;');
    expect(glsl).toContain('vec2 df64_add(vec2 a');
  });
});

const CONVERTED = `"use typeshade";
const _fp64: f32 = 2;
export function h(x: f32): f32 {
  return f32(f64(x)) + _fp64;
}`;

const FIELD_ONLY = `"use typeshade";
class P { d: f64; }
const _fp64: f32 = 2;
export function h(x: f32): f32 {
  return x + _fp64;
}`;

describe('the name of the fp64 guard', () => {
  it.each([
    ['only converts to f64 and back', CONVERTED],
    ['has f64 only in a struct field', FIELD_ONLY],
  ])('is reserved in a module that %s, which gets no guard binding', (_, source) => {
    for (const [path, text] of Object.entries(wgslTexts(source))) {
      expect(text, path).toContain('const _fp64_: f32 = 2.0;');
      expect(text, path).not.toContain('var _fp64:');
    }
  });

  it('is reserved with the integer flavor, which adds no guard binding', () => {
    const text = emitModule(bothTake(GUARD).result.module, { fp64Flavor: 'integer' });
    expect(text).toContain('const _fp64_: f32 = 2.0;');
    expect(text).not.toContain('var _fp64:');
  });

  it('renames a function of the author that has it', () => {
    for (const [path, text] of Object.entries(wgslTexts(GUARD_FUNCTION))) {
      expect(text, path).toContain('var _fp64: texture_2d<f32>;');
      expect(text, path).toContain('fn _fp64_(v: f32)');
    }
  });

  it('renames a local and a helper parameter that have it', () => {
    const funcs = emitFuncs(bothTake(GUARD_LOCAL).result.module.funcs);
    for (const [path, text] of Object.entries({ ...everyText(GUARD_LOCAL), funcs })) {
      expect(text, path).toContain('(_fp64_ + 1.0)');
      expect(text, path).toContain('_fp64_ += k(x)');
    }
  });

  it('keeps a struct field that has it, and a constant of a module with no f64', () => {
    for (const [path, text] of Object.entries(wgslTexts(GUARD_FIELD)))
      expect(text, path).not.toContain('_fp64_1');
    expect(bothTake(GUARD_FIELD).result.wgsl).toContain('_fp64: f32,');
    expect(bothTake(NO_DOUBLE).result.wgsl).toContain('const _fp64: f32 = 2.0;');
  });
});

const shared = (of: Expr): Expr => {
  let e = of;
  for (let i = 0; i < 40; i++) e = { op: 'binop', type: f32T, bop: '+', a: e, b: e };
  return e;
};

describe('renameMadeFunctions', () => {
  const call = (fn: string): Expr => ({ op: 'call', type: f32T, fn, args: [] });
  const gives = (name: string): FuncDecl => ({
    name,
    params: [],
    ret: f32T,
    body: [{ s: 'return', expr: { op: 'lit', type: f32T, value: 1 } }],
  });
  const module: ModuleDecl = {
    consts: [{ name: 'k', type: f32T, wgslValue: 0, cpuValue: 0, valueExpr: call('a_into') }],
    structs: [
      { name: 'V', fields: [{ name: 'c_into', type: f32T, location: 0, attr: '@location(0)' }] },
      { name: 'U', fields: [{ name: 'd_into', type: f32T }] },
    ],
    bindings: [
      {
        group: 0,
        binding: 0,
        name: 'u',
        space: 'uniform',
        type: { kind: 'struct', name: 'U' },
        glsl: 'loose',
      },
    ],
    vars: [{ name: 'v', space: 'private', type: f32T, init: call('b_into') }],
    externs: [{ name: 'x', type: f32T, spelling: { wgsl: 'b_into', glsl: 'b_into' } }],
    funcs: [
      markMade(gives('a_into')),
      markMade(gives('b_into')),
      markMade(gives('c_into')),
      markMade(gives('d_into')),
      markMade(gives('e_into')),
      markMade(gives('gone_into')),
      {
        ...gives('fs'),
        stage: 'fragment',
        ret: { kind: 'struct', name: 'V' },
        body: [],
      },
    ],
  };

  const plan: TargetSpellings = {
    funcs: new Map([['gone', 'gone_into']]),
    entries: new Map(),
    consts: new Map([['k', 'a_into']]),
    vars: new Map(),
    bindings: new Map(),
    overrides: new Map(),
    structs: new Map(),
    members: new Map([['c', 'gone_into']]),
    hostStructs: new Set(),
    uniformBlocks: new Map([['u', { block: 'e_into', member: 'u_member' }]]),
  };

  it('visits a node that many places read once, and keeps it one node', () => {
    const value: FuncDecl = {
      ...gives('fs'),
      body: [{ s: 'return', expr: shared(call('a_into')) }],
    };
    const out = renameMadeFunctions(
      { ...module, funcs: [markMade(gives('a_into')), value] },
      plan,
      'wgsl',
      'declarations',
    );
    const [top] = out.funcs[1]!.body;
    expect(top).toMatchObject({ s: 'return', expr: { op: 'binop' } });
    if (top!.s !== 'return' || top!.expr?.op !== 'binop') return;
    expect(top!.expr.a).toBe(top!.expr.b);
  });

  it('avoids the planned names of what it declares and an extern spelling, and follows the calls of an initializer', () => {
    const out = renameMadeFunctions(module, plan, 'wgsl', 'declarations');
    expect(out.funcs.map((f) => f.name)).toEqual([
      'a_into_',
      'b_into_',
      'c_into',
      'd_into',
      'e_into_',
      'gone_into',
      'fs',
    ]);
    expect(out.consts[0]!.valueExpr).toMatchObject({ fn: 'a_into_' });
    expect(out.vars![0]!.init).toMatchObject({ fn: 'b_into_' });
  });

  it('avoids a global that the GLSL writer declares for an entry field or a loose field', () => {
    const out = renameMadeFunctions(module, undefined, 'glsl', 'declarations and callers');
    expect(out.funcs.map((f) => f.name)).toEqual([
      'a_into',
      'b_into_',
      'c_into_',
      'd_into_',
      'e_into',
      'gone_into',
      'fs',
    ]);
  });
});

const CELL_HELPER = `"use typeshade";
function c(start: f32): f32 {
  let k = start;
  const add = (a: f32): f32 => { k += a; return k; };
  const g = add;
  return g(1) + add(2);
}
@fragment export function fs(c_add_cells_f32_at: location<0, f32>): vec4 {
  return vec4(c(c_add_cells_f32_at), 0, 0, 1);
}`;

describe('a function that a pass makes and an entry input that takes no struct', () => {
  it('gives way to the input in GLSL, which declares both as globals (#3186)', () => {
    const { glsl } = bothTake(CELL_HELPER).result;
    expect(glsl!.fragment).toContain('in float c_add_cells_f32_at;');
    expect(glsl!.fragment).toContain('float c_add_cells_f32_at_(');
    expect(declaredTwice(glsl!.fragment)).toEqual([]);
  });
});

const WAVES = 'sin(x*2.+1.)*cos(x*3.+2.)+sin(x*5.+x*4.)*cos(x*7.+6.)+sqrt(x*x+9.)*(x+3.)*(x+5.)';
const OUTLINED = `"use typeshade";
interface V { pos: builtin<"position">; _flow1_shared: location<0, f32>; }
@vertex export function vs(x: location<0, f32>): V {
  return { pos: vec4(${WAVES}, 0., 0., 1.), _flow1_shared: x };
}
@fragment export function fs(v: V): vec4 {
  const x = v._flow1_shared;
  return vec4(${WAVES}, 0., 0., 1.);
}`;

const STARTED = `"use typeshade";
const C = 1. / 0.;
let K: f32 = C;
export function h(): f32 { return K; }`;

const MAKERS = `"use typeshade";
class P { a: f32 = 1; }
let g: P;
let tile: array<f32, 4>;
declare const xs: storage<array<f32, 4>, "read">;
declare const ys: storage<array<f32, 4>, "read">;
declare const e: uniform<f32>;
function solo(p: P): f32 { p.a = p.a + 2; return p.a; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function at(a: array<f32, 4>, i: i32): f32 { a[i] += 1; return a[0]; }
function first(a: array<f32, 4>): f32 { return a[0]; }
function w(v: f32): f32 { return v + 1; }
function pick(v: f32, up: boolean): f32 {
  let s = v;
  for (let i = 0; i < 4; i++) { if (up) { s += f32(i) * v; } else { s -= f32(i); } }
  return s;
}
@fragment export function fs(x: location<0, f32>): location<0, vec4> {
  g = new P();
  let own = new P();
  const d = f64(x);
  return vec4(
    solo(g) + bump(g) + bump(own) + at(tile, 1) + first(x > 0 ? xs : ys) + mod(w(x), 3.) + (x - 2.) ** 3.,
    smoothstep(e, e, x), pick(x, true) + pick(x * 2., false), f32(d * d));
}`;

const FUSED = `"use typeshade";
declare const input: storage<array<f32>, "read_write">;
declare const output: storage<array<f32>, "read_write">;
function produce(base: u32): array<f32, 12> {
  let p: array<f32, 12> = fill<f32, 12>(0.);
  for (let i: u32 = 0; i < 12; i++) p[i] = input[base + i];
  return p;
}
function transform(p: array<f32, 12>, x: f32): vec2f { return vec2f(p[0] * x, p[11]); }
function consume(v: vec2f): f32 { return v.x + v.y; }
function run(x: f32): f32 {
  const p = produce(0);
  const v = transform(p, x);
  const answer = consume(v);
  return answer;
}
@compute([1]) export function main(): void { output[0] = run(2.); }`;

const CHECKED = `"use typeshade";
class Shape { r: f32 = 1; }
class Disc extends Shape { area(): f32 { return this.r; } }
class Square extends Shape { side: f32 = 2; }
@fragment export function fs(): vec4 { const s: Shape = new Disc(); const q = s as Square; return vec4(q.side, 0., 0., 1.); }`;

const ATOMIC = `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
declare const ops: storage<array<vec2u>>;
@compute([1])
export function main(g: builtin<"global_invocation_id">): void {
  atomicStoreMax(vis[0], ops[g.x]);
}`;

const unmarked = (authored: ModuleDecl, lowered: ModuleDecl): string[] => {
  const names = new Set(authored.funcs.map((f) => f.name));
  return lowered.funcs
    .filter((f) => !names.has(f.name) && f.stage === undefined && !isMade(f))
    .map((f) => f.name);
};

describe('a region that the compiler outlines', () => {
  it('takes another name than an entry field of the author', () => {
    const { module } = bothTake(OUTLINED).result;
    expect(unmarked(module, restructureCalls(module))).toEqual([]);
    const texts = everyText(OUTLINED);
    expect(texts['glsl']).toContain('vec4 _flow1_shared_(');
    for (const [path, text] of Object.entries(texts)) expect(declaredTwice(text), path).toEqual([]);
  });
});

describe('each pass that adds a function marks it', () => {
  it.each([STARTED, MAKERS])('in program %#', (source) => {
    const { module } = bothTake(source).result;
    for (const lower of [
      () => lowerWgsl(module, 'O0'),
      () => lowerWgsl(module, 'O2'),
      () => lowerForGlsl(module, undefined, 'host'),
    ]) {
      let lowered: ModuleDecl;
      try {
        lowered = lower();
      } catch (error) {
        expect(String(error)).toContain('glsl');
        continue;
      }
      expect(unmarked(module, lowered)).toEqual([]);
      expect(lowered.funcs.some(isMade)).toBe(true);
      const written = new Set(module.funcs.map((f) => f.name));
      expect(lowered.funcs.filter((f) => written.has(f.name) && isMade(f))).toEqual([]);
    }
  });

  it('marks the function that joins a producer to its consumer', () => {
    const { module } = bothTake(FUSED).result;
    const joined = restructureCalls(module);
    expect(joined.funcs.some((f) => f.name.endsWith('_fused'))).toBe(true);
    expect(unmarked(module, joined)).toEqual([]);
  });

  it('marks the helper of a run-time check and the push of the atomic fallback', () => {
    const checked = bothTake(CHECKED).result.module;
    const wrapped = lowerForGlsl(checked, undefined, 'host');
    expect(wrapped.funcs.some((f) => f.name.endsWith('_checked'))).toBe(true);
    expect(unmarked(checked, wrapped)).toEqual([]);
    const atomic = bothTake(ATOMIC).result.module;
    const fallback = atomicFallback(atomic);
    if ('none' in fallback) throw new Error(fallback.none);
    expect(unmarked(atomic, fallback.module)).toEqual([]);
  });
});
