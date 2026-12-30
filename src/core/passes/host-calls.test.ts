import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { emitModule } from '../backends/wgsl.js';
import { emitGlslFragment } from '../backends/glsl.js';
import type { Expr, ModuleDecl, ShaderType } from '../ir/index.js';
import { readLocalsInPlace } from './local-places.js';
import type { ExternDecl } from '../ir/host-functions.js';
import { mapStmt } from './opt/ir-transform.js';
import { autoInline } from './auto-inline.js';
import { inlineLinearAll } from './inline-linear.js';
import { inlineFn } from './inline.js';
import { algebraicSimplify } from './opt/algebraic.js';
import { constFold } from './opt/const-fold.js';
import { memberFold } from './opt/member-fold.js';
import { ifConvert } from './opt/if-convert.js';
import { grad } from './grad.js';
import { proveKernels } from './parallel-loop.js';
import { rewriteDerivatives } from './derivative-rewrite.js';
import { uniformityViolations } from './uniformity.js';
import { fnReads, fnWrites, HOST_STATE } from './effects.js';
import { constProp } from './opt/const-prop.js';
import { copyProp } from './opt/copy-prop.js';
import { deadBranch } from './opt/dead-branch.js';
import { loopLoadReuse } from './opt/loop-load-reuse.js';
import { sinkAggregateInit } from './opt/sink-aggregate-init.js';
import { splitLocalArrays } from './opt/sroa.js';
import { varToLet } from './opt/var-to-let.js';

function hosted(source: string, ...names: readonly string[]): ModuleDecl {
  const r = compile(`"use typeshade";\n${source}`, { fileName: 'm.shade.ts' });
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const m = r.module;
  const externs: ExternDecl[] = m.funcs
    .filter((f) => names.includes(f.name))
    .map((f) => ({ kind: 'function', name: f.name, params: f.params, ret: f.ret }));
  const globals = m.bindings.filter((b) => b.name.startsWith('ext_'));
  externs.push(...globals.map((b) => ({ name: b.name, type: b.type })));
  const isGlobal = new Set(globals.map((b) => b.name));
  const mark = (e: Expr): Expr => {
    if (e.op === 'varref' && e.name === 'sw_q') return { op: 'param', type: e.type, name: 'q' };
    if (e.op === 'varref' && isGlobal.has(e.name))
      return { op: 'externref', type: e.type, name: e.name };
    if (e.op === 'call' && names.includes(e.fn)) {
      const { declRef: _declRef, ...rest } = e;
      return { ...rest, host: true };
    }
    return e;
  };
  return {
    ...m,
    externs,
    bindings: m.bindings.filter((b) => !isGlobal.has(b.name) && b.name !== 'sw_q'),
    funcs: m.funcs
      .filter((f) => !names.includes(f.name))
      .map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, mark)) })),
  };
}

function renamed(m: ModuleDecl, from: string, to: string): ModuleDecl {
  const name = (e: Expr): Expr => (e.op === 'call' && e.fn === from ? { ...e, fn: to } : e);
  return {
    ...m,
    externs: (m.externs ?? []).map((x) => (x.name === from ? { ...x, name: to } : x)),
    funcs: m.funcs.map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, name)) })),
  };
}

const HOST = `function hostF(x: f32): f32 { return x; }
function hostG(x: f32): f32 { return x + 1.; }
declare const ext_gain: uniform<f32>;
`;

function texts(m: ModuleDecl): { wgsl: string; glsl: string } {
  return {
    wgsl: emitModule(m),
    glsl: emitGlslFragment(m, 'fragment', { entryPoints: true }).source,
  };
}

const calls = (text: string): string[] => text.match(/host\w*\([^;{]*?\)|ext_gain/g) ?? [];

const count = (text: string, name = 'hostF'): number => text.split(`${name}(`).length - 1;

function fragment(body: string, extra = '', names = ['hostF', 'hostG']): ModuleDecl {
  return hosted(
    `${HOST}${extra}
@fragment export function fs(q: location<0, f32>): location<0, f32> {
${body}
}`,
    ...names,
  );
}

function both(m: ModuleDecl, check: (text: string) => void): void {
  const t = texts(m);
  check(t.wgsl);
  check(t.glsl);
}

describe('the effect tables', () => {
  it('give a host function, and each function that reaches it, the host state', () => {
    const m = fragment('return twice(q);', 'function twice(x: f32): f32 { return hostF(x) * 2.; }');
    for (const name of ['hostF', 'twice', 'fs'])
      for (const names of [fnWrites(m).get(name)?.outside, fnReads(m).get(name)]) {
        expect(names).toContain(HOST_STATE);
        expect(names).toContain('ext_gain');
      }
  });
});

describe('a written host call runs as often as written, in order', () => {
  it('cse and cse-local keep two equal calls', () => {
    both(fragment('return hostF(q) + hostF(q);'), (t) => expect(count(t)).toBe(2));
    both(fragment('const a = hostF(q * 2.);\nconst b = hostF(q * 2.);\nreturn a + b;'), (t) =>
      expect(count(t)).toBe(2),
    );
  });

  it('gvn keeps a call in an arm and the call before it', () => {
    both(
      fragment(`let r = hostF(q * q + 1.);
if (q > 0.) { r += hostF(q * q + 1.); }
return r;`),
      (t) => expect(count(t)).toBe(2),
    );
  });

  it('dce keeps a call whose value is not read', () => {
    both(fragment('const unused = hostF(1.);\nconst other = hostG(2.) + 1.;\nreturn q;'), (t) => {
      expect(count(t)).toBe(1);
      expect(count(t, 'hostG')).toBe(1);
      expect(t.indexOf('hostF(')).toBeLessThan(t.indexOf('hostG('));
    });
  });

  it('licm leaves an invariant call in its loop', () => {
    both(
      fragment(`let r = 0.;
for (let i = 0; i < 100; i++) { r += hostF(q * 2.); }
return r;`),
      (t) => expect(t.indexOf('hostF(')).toBeGreaterThan(t.indexOf('for (')),
    );
  });

  it('unroll runs each copy of a call once, in order', () => {
    both(
      fragment(`let r = 0.;
for (let i = 0; i < 3; i++) { r += hostF(f32(i)); }
return r;`),
      (t) => expect(calls(t)).toEqual(['hostF(0.0)', 'hostF(1.0)', 'hostF(2.0)']),
    );
  });

  it('if-convert keeps a call in its arm', () => {
    both(
      fragment(`let r = 0.;
if (q > 0.) { r = hostF(q); } else { r = hostG(q); }
return r;`),
      (t) => {
        expect(t).toContain('if (');
        expect(count(t)).toBe(1);
        expect(count(t, 'hostG')).toBe(1);
      },
    );
  });

  it('if-convert keeps a host function with the name of a builtin in its arm', () => {
    const m = renamed(
      fragment(`let r = 0.;
if (q > 0.) { r = hostF(q); } else { r = 1.; }
return r;`),
      'hostF',
      'saturate',
    );
    expect(emitModule(ifConvert(m))).toContain('if (');
  });

  it('guard-producers does not move a call into an arm', () => {
    both(
      fragment(`const a = hostF(q) * 2.;
let r = 0.;
if (q > 0.) { r = a; } else { r = 1.; }
return r;`),
      (t) => expect(t.indexOf('hostF(')).toBeLessThan(t.indexOf('if (')),
    );
  });

  it('a local read from the element it copies does not run the call that names it again', () => {
    const i32: ShaderType = { kind: 'scalar', scalar: 'i32' };
    const P: ShaderType = { kind: 'struct', name: 'P' };
    const list: ShaderType = { kind: 'array', elem: P, size: 4 };
    const call: Expr = { op: 'call', type: i32, fn: 'hostI', args: [], host: true };
    const element: Expr = {
      op: 'index',
      type: P,
      base: { op: 'varref', type: list, name: 'items' },
      idx: call,
    };
    const local: Expr = { op: 'varref', type: P, name: 'p' };
    const m: ModuleDecl = {
      consts: [],
      structs: [{ name: 'P', fields: [{ name: 'a', type: i32 }] }],
      bindings: [],
      vars: [{ name: 'items', type: list, space: 'private' }],
      externs: [{ kind: 'function', name: 'hostI', params: [], ret: i32 }],
      funcs: [
        {
          name: 'f',
          params: [],
          ret: i32,
          body: [
            { s: 'let', name: 'p', expr: element },
            {
              s: 'return',
              expr: {
                op: 'binop',
                type: i32,
                bop: '+',
                a: { op: 'member', type: i32, base: local, field: 'a' },
                b: { op: 'member', type: i32, base: local, field: 'a' },
              },
            },
          ],
        },
      ],
    };
    const body = JSON.stringify(readLocalsInPlace(m).funcs[0]!.body);
    expect(body.split('"hostI"').length - 1).toBe(1);
  });

  it('a double-precision lowering keeps each call', () => {
    const m = fragment('const a = f64(hostF(q)) * f64(hostF(q));\nreturn f32(a);');
    expect(count(emitModule(m))).toBe(2);
  });

  it('small inlining keeps a helper that reaches a host function, called twice', () => {
    const helper = 'function twice(x: f32): f32 { return hostF(x) * 2.; }';
    both(fragment('return twice(q) + twice(q);', helper), (t) => {
      expect(count(t)).toBe(1);
      expect(count(t, 'twice')).toBe(3);
    });
  });

  it('small inlining does not copy a call into a parameter read twice', () => {
    const helper = 'function sq(x: f32): f32 { return x * x; }';
    both(fragment('return sq(hostF(q));', helper), (t) => expect(count(t)).toBe(1));
  });

  it.each([
    ['inlineFn', (m: ModuleDecl) => inlineFn(m, 'sq')],
    ['autoInline', (m: ModuleDecl) => autoInline(m)],
    ['inlineLinearAll', (m: ModuleDecl) => inlineLinearAll(m)],
  ])('%s does not copy a call into a parameter read twice', (_name, pass) => {
    const m = fragment('return sq(hostF(q));', 'function sq(x: f32): f32 { return x * x; }');
    expect(count(emitModule(pass(m)))).toBe(1);
  });

  it.each([
    ['inlineFn', (m: ModuleDecl) => inlineFn(m, 'g')],
    ['autoInline', (m: ModuleDecl) => autoInline(m)],
    ['inlineLinearAll', (m: ModuleDecl) => inlineLinearAll(m)],
  ])('%s does not move a host global after a call', (_name, pass) => {
    const m = fragment(
      'return g(ext_gain) + hostF(q);',
      'function g(x: f32): f32 { return hostG(q0()) + x; }\nfunction q0(): f32 { return 1.; }',
    );
    const t = emitModule(pass(m));
    expect(t).toMatch(/\bg\(_hs\d\)/);
    expect(t.indexOf('= ext_gain')).toBeLessThan(t.indexOf('hostF('));
  });

  it('algebraic simplification drops no call', () => {
    const m = hosted(
      `function hostI(x: i32): i32 { return x; }
@fragment export function fs(q: location<0, f32>): location<0, f32> {
  const i = i32(q);
  const a = hostI(i) - hostI(i);
  const b = hostI(i) * 0;
  return f32(a + b);
}`,
      'hostI',
    );
    expect(count(emitModule(m), 'hostI')).toBe(3);
    expect(count(emitModule(algebraicSimplify(m)), 'hostI')).toBe(3);
  });

  it('const-fold does not compute a host function that has the name of a builtin', () => {
    const lit: Expr = { op: 'lit', type: { kind: 'scalar', scalar: 'f32' }, value: 2 };
    const call: Expr = { op: 'call', type: lit.type, fn: 'saturate', args: [lit], host: true };
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [],
      externs: [
        {
          kind: 'function',
          name: 'saturate',
          params: [{ name: 'x', type: lit.type }],
          ret: lit.type,
        },
      ],
      funcs: [{ name: 'f', params: [], ret: lit.type, body: [{ s: 'return', expr: call }] }],
    };
    expect(constFold(m).funcs[0]!.body[0]).toEqual({ s: 'return', expr: call });
  });

  it('member-fold drops no call and moves no host global past one', () => {
    both(fragment('return vec2(hostF(q), 2.).y;'), (t) => expect(count(t)).toBe(1));
    const m = fragment('const c = vec2(ext_gain, 0.);\nconst a = hostF(q);\nreturn c.x + a;');
    const t = emitModule(memberFold(m));
    expect(calls(t)[0]).toBe('ext_gain');
    both(m, (text) => expect(calls(text).slice(0, 2)).toEqual(['ext_gain', 'hostF(q)']));
  });

  it('keeps a host global read on each side of a call, and merges it where no call stands', () => {
    both(fragment('const a = ext_gain;\nconst b = hostF(q);\nreturn a + b + ext_gain;'), (t) => {
      expect(t.indexOf('ext_gain')).toBeLessThan(t.indexOf('hostF('));
      expect(t.lastIndexOf('ext_gain')).toBeGreaterThan(t.indexOf('hostF('));
    });
    both(fragment('return (ext_gain * q + 1.) * (ext_gain * q + 1.);'), (t) =>
      expect(t.split('ext_gain').length - 1).toBe(1),
    );
  });

  it('a struct constructor keeps the order of the calls', () => {
    const m = fragment(
      'const s = new S(hostF(1.), hostF(2.));\nreturn hostG(0.) + new S(hostF(3.), ext_gain).a + s.a + s.b;',
      'class S { a: f32; b: f32; constructor(a: f32, b: f32) { this.a = a; this.b = b; } }',
    );
    const t = texts(m).glsl;
    expect(calls(t)).toEqual(['hostF(1.0)', 'hostF(2.0)', 'hostG(0.0)', 'hostF(3.0)']);
  });
});

describe('the GLSL writes each host call once', () => {
  it('under a float remainder, a compound remainder and a compound division', () => {
    const m = fragment(`let a = hostF(q) % 2.;
a %= hostF(q + 1.);
const v = [a, q];
v[i32(hostG(q))] /= 2;
return a + v[0];`);
    const t = texts(m).glsl;
    expect(count(t)).toBe(2);
    expect(count(t, 'hostG')).toBe(1);
  });
});

describe('a temporary of a writer never meets the name of a host function', () => {
  const minted = [
    '_dh0',
    '_seq0',
    '_i1a0',
    'readAt_g',
    'readAt_fs_v',
    '_mod_f32',
    '_smoothstep_f32',
    '_dst',
    '_out',
    '_ret',
    'typeshade_frag_pos',
    '_popcnt',
    '_idiv',
    '_f2i',
    '_msb',
    '_hs0',
    '_sel0',
    '_av0',
    '_lc0',
    '_cse0',
    '_at',
    '_pl0',
    '_i0a0',
    '_guard0',
    '_licm0',
    '_c0',
    '_sc0',
    '_switchContinue0',
    '_match0',
  ];

  it.each(minted)('%s', (name) => {
    const m = renamed(
      hosted(
        `${HOST}class S { a: f32; b: f32; constructor(a: f32, b: f32) { this.a = a; this.b = b; } }
function kill(x: f32): f32 { if (x > 3.) { discard; } return x; }
function readAt(a: array<f32, 2>, k: i32): f32 { a[k] += 1.; return a[k]; }
let g: array<f32, 2> = [0., 1.];
@fragment export function fs(q: location<0, f32>): location<0, f32> {
  const i = i32(q);
  const n = i / i32(q * 3.) + i32(countOneBits(i));
  const t = new S(kill(q), kill(q + 1.));
  let s = 0.;
  for (let k = 0; k < 40; k++) {
    switch (k) { case 1: { continue; } default: { s += 1.; } }
  }
  let v: array<f32, 2> = [q, q];
  const c = mod(kill(q), 2.) + smoothstep(q, q * 2., hostF(q + 1.)) + readAt(v, i) + readAt(g, i);
  return f32(n) + s + c + t.a + mod(hostG(q), q);
}`,
        'hostF',
        'hostG',
      ),
      'hostF',
      name,
    );
    for (const emit of [emitModule, (x: ModuleDecl) => texts(x).glsl]) {
      let text: string;
      try {
        text = emit(m);
      } catch (e) {
        expect(String(e)).toContain('not supported yet');
        continue;
      }
      expect(text).not.toMatch(
        new RegExp(`\\b(let|var|const|float|int|uint|bool|void|fn|[iu]?vec\\d) ${name}\\b`),
      );
    }
  });
});

describe('analyses that read a host call', () => {
  it('the derivative rewrite moves a derivative past no host call', () => {
    const rewritten = (arm: string, first: string): boolean => {
      const m = hosted(
        `${HOST}declare const sw_q: uniform<f32>;
@fragment export function fs(q: location<0, f32>): location<0, f32> {
  let r = ${first};
  if (sw_q > 0.) { r = dpdx(${arm}); }
  return r;
}`,
        'hostF',
        'hostG',
      );
      expect(uniformityViolations(m).map((v) => v.callee)).toEqual(['dpdx']);
      return rewriteDerivatives(m).module !== m;
    };
    expect(rewritten('q * 2.', '0.')).toBe(true);
    expect(rewritten('q * ext_gain', '0.')).toBe(true);
    expect(rewritten('q * ext_gain', 'hostG(q)')).toBe(true);
    expect(rewritten('hostF(q)', '0.')).toBe(false);
  });

  it('uniformity reads a host call as at most as uniform as its arguments', () => {
    const m = hosted(
      `function hostB(x: f32): bool { return x > 0.; }
declare const sw_q: uniform<f32>;
@fragment export function fs(q: location<0, f32>): location<0, f32> {
  let r = 0.;
  if (hostB(sw_q)) { r = dpdx(q); }
  return r;
}`,
      'hostB',
    );
    expect(uniformityViolations(m).map((v) => v.callee)).toEqual(['dpdx']);
  });

  it('a loop with a host call is not independent', () => {
    const m = hosted(
      `function hostF(x: f32): f32 { return x; }
function viaHelper(x: f32): f32 { return hostF(x); }
export function render(n: u32, out: array<f32>) {
  for (let i: u32 = 0; i < n; i++) { out[i] = viaHelper(f32(i)); }
}`,
      'hostF',
    );
    const loop = proveKernels(m)[0]!.loops[0]!;
    expect(loop.ok ? undefined : loop.refusal).toMatchObject({ rule: 'R6', why: 'host' });
  });

  it('grad refuses a function that reaches a host function', () => {
    const m = hosted(
      `function hostF(x: f32): f32 { return x; }
export function f(x: f32): f32 { return x * hostF(x); }`,
      'hostF',
    );
    expect(() => grad(m, 'f', 'x')).toThrow(/not supported yet/);
    expect(() => grad(m, 'f', ['x'], { mode: 'reverse' })).toThrow(/not supported yet/);
  });
});

const bodyOf = (m: ModuleDecl): string => JSON.stringify(m.funcs.at(-1)!.body);

const eventsOf = (m: ModuleDecl): string[] =>
  [...bodyOf(m).matchAll(/"fn":"(host\w)"|"name":"(ext_gain)"/g)].map((x) => x[1] ?? x[2]!);

function keeps(pass: (m: ModuleDecl) => ModuleDecl, m: ModuleDecl, order: readonly string[]): void {
  expect(eventsOf(m)).toEqual([...order]);
  const out = pass(m);
  expect(bodyOf(out)).not.toBe(bodyOf(m));
  expect(eventsOf(out)).toEqual([...order]);
}

const loopNest = (element: string): ModuleDecl =>
  hosted(
    `function hostF(x: f32): f32 { return x; }
declare const input: storage<array<f32>, "read_write">;
export function f(n: u32): array<f32, 6> {
  let values: array<f32, 6> = [0., 0., 0., 0., 0., 0.];
  for (let k: u32 = 0; k < 6; k++) {
    for (let r: u32 = 0; r < 3; r++) { values[k] += ${element}; }
  }
  return values;
}`,
    'hostF',
  );

describe('each optimizer pass keeps each host call and read in place (D5)', () => {
  it('const-prop', () => {
    keeps(
      constProp,
      fragment(`const two = 2.;
const a = ext_gain;
const b = hostF(two);
const c = hostF(two);
return a + b + c + ext_gain;`),
      ['ext_gain', 'hostF', 'hostF', 'ext_gain'],
    );
  });

  it('copy-prop', () => {
    keeps(
      copyProp,
      fragment(`const p = q;
const a = ext_gain;
const b = hostF(p);
const c = hostF(p);
return a + b + c + ext_gain;`),
      ['ext_gain', 'hostF', 'hostF', 'ext_gain'],
    );
  });

  it('var-to-let', () => {
    keeps(
      varToLet,
      fragment(`let a = ext_gain;
let b = hostF(q);
let unused = hostG(q);
return a + b + ext_gain;`),
      ['ext_gain', 'hostF', 'hostG', 'ext_gain'],
    );
  });

  it('loop-load-reuse moves no load of a loop that holds a host call', () => {
    const plain = loopNest('input[r]');
    expect(bodyOf(loopLoadReuse(plain))).not.toBe(bodyOf(plain));
    const m = loopNest('input[r] * hostF(1.)');
    expect(bodyOf(loopLoadReuse(m))).toBe(bodyOf(m));
  });

  it('sink-aggregate-init', () => {
    keeps(
      sinkAggregateInit,
      fragment(`let other: array<f32, 2> = [hostF(q), ext_gain];
let v: array<f32, 2> = other;
if (q > 0.) { v = [hostG(q), 0.]; }
return v[0] + v[1];`),
      ['hostF', 'ext_gain', 'hostG'],
    );
  });

  it('dead-branch', () => {
    keeps(
      deadBranch,
      fragment(`let r = 0.;
if (hostF(q) > 0.) { }
if (true) { r += hostG(q); }
return r;`),
      ['hostF', 'hostG'],
    );
  });

  it('sroa', () => {
    keeps(
      splitLocalArrays,
      fragment(`let v: array<f32, 2> = [hostF(q), hostG(q)];
v[0] += ext_gain;
return v[0] + v[1];`),
      ['hostF', 'hostG', 'ext_gain'],
    );
  });
});
