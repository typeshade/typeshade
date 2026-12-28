// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../../testing/both-halves.js';
import { inline, prune } from '../../../../emit-prod.js';
import { emitGlslModule, emitModule, emitModuleAt, lowerWgsl, reflect } from '../../../../index.js';
import type { Expr, ModuleDecl, ShaderType, Stmt } from '../../../ir/index.js';
import { compileModule } from '../../../oracle.js';
import { foldInlinedStructs } from '../fold-inlined-structs.js';
import { fixpoint } from '../optimize.js';
import { splitLocalStructs } from './structs.js';

const moduleOf = (source: string): ModuleDecl =>
  bothTake(`"use typeshade";\n${source}`).result.module;

const ARGS = [
  [1, 2, 3],
  [-4.5, 0.25, 9],
  [0, 0, 0],
] as const;

const sameValues = (source: string): ModuleDecl => {
  const m = moduleOf(source);
  const run = (x: ModuleDecl): number[] =>
    ARGS.map((a) => (compileModule(x).fns.f as (...v: number[]) => number)(...a));
  const out = lowerWgsl(m, 'O2');
  expect(run(out)).toEqual(run(lowerWgsl(m, 'O0')));
  expect(run(out)).toEqual(run(m));
  return out;
};

const localsOf = (m: ModuleDecl, fn = 'f'): string[] =>
  m.funcs
    .find((f) => f.name === fn)!
    .body.flatMap((s) => (s.s === 'let' || s.s === 'var' ? [s.name] : []));

const structLocals = (m: ModuleDecl, fn = 'f'): number =>
  m.funcs
    .find((f) => f.name === fn)!
    .body.filter(
      (s) =>
        (s.s === 'let' && s.expr.type.kind === 'struct') ||
        (s.s === 'var' && s.type.kind === 'struct'),
    ).length;

const fragment = (body: string, head = ''): ModuleDecl =>
  moduleOf(`${head}
@fragment export function fs(q: location<0, vec2>): vec4 { ${body} }`);

const ROW = `declare const t: texture_2d<f32>;
class Row { a: vec4; b: vec4; constructor(i: i32) {
  this.a = textureLoad(t, vec2i(0, i), 0); this.b = textureLoad(t, vec2i(1, i), 0); } }`;

describe('splitLocalStructs', () => {
  it('replaces a constructed object that only its fields are read from by one local each', () => {
    const m = fragment('const r = new Row(i32(q.x)); return r.a * r.b;', ROW);
    expect(emitModule(m)).toContain('struct Row');
    expect(emitModule(m, { plugins: [prune()] })).not.toContain('Row');
    for (const text of [emitModule(m), emitGlslModule(m, 'fragment')]) {
      expect(text).not.toMatch(/Row\(|: Row\b|Row _/);
      expect(text).toMatch(/_self_a = [\s\S]*_self_b = [\s\S]*_self_a \* [\w]*_self_b/);
      expect(text.match(/textureLoad\(|texelFetch\(/g)).toHaveLength(2);
    }
    expect(emitModuleAt(m, 'O2')).toBe(emitModule(m));
    expect(reflect(m).structs.map((s) => s.name)).toEqual(['Row']);
  });

  it('waits for a read that memberFold still folds, so a copy of an object gets no local', () => {
    const m = fragment(
      'const p: P = mk(q.x); const r: P = { ...p }; return vec4(r.x, r.y, 0., 1.);',
      'class P { x: f32; y: f32 }\nfunction mk(k: f32): P { return { x: k, y: 2. }; }',
    );
    expect(emitModule(m)).toContain('return vec4<f32>(q.x, 2.0, 0.0, 1.0);');
    expect(emitGlslModule(m, 'fragment')).toContain('vec4(q.x, 2.0, 0.0, 1.0)');
  });

  it('keeps each value, also of a nested object and an array field', () => {
    const out = sameValues(`interface In { x: f32; y: f32 }
interface Out { inner: In; list: array<f32, 3>; k: f32 }
export function f(a: f32, b: f32, c: f32): f32 {
  const o: Out = { inner: { x: a * b, y: c + 1. }, list: [a, b, c], k: b };
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += o.list[i]; }
  return o.inner.x - o.inner.y + s * o.k + o.list[2];
}`);
    expect(structLocals(out)).toBe(0);
  });

  it('runs each field initializer once, in field order, and keeps the effect of an unread one', () => {
    const out = sameValues(`let n: f32 = 0.;
function next(k: f32): f32 { n = n * 10. + k; return n; }
interface P { x: f32; y: f32; z: f32 }
export function f(a: f32, b: f32, c: f32): f32 {
  n = 0.;
  const p: P = { x: next(a), y: next(b), z: next(c) };
  return p.z - p.x + n;
}`);
    expect(structLocals(out)).toBe(0);
    expect(
      JSON.stringify(out.funcs.find((f) => f.name === 'f')!.body).match(/"fn":"next"/g),
    ).toHaveLength(3);
  });

  it('takes no name that the module or the function holds', () => {
    const m = moduleOf(`interface P { a: f32; a_: f32 }
const p_a: f32 = 7.;
export function f(x: f32, b: f32, c: f32): f32 {
  const p: P = { a: x + 1., a_: x * b };
  return p.a + p.a_ + p_a + c;
}`);
    const out = splitLocalStructs(m);
    expect(localsOf(out)).toEqual(['p_a_e', 'p_a_e_e']);
    expect(new Set(localsOf(out)).size).toBe(2);
    expect(compileModule(out).fns.f!(1, 2, 3)).toEqual(compileModule(m).fns.f!(1, 2, 3));
  });

  it('leaves an object that is read whole, written, compared or passed', () => {
    const uses = [
      'const p: P = { x: a, y: b }; return len(p) + p.x;',
      'const p: P = { x: a, y: b }; p.x += c; return p.x + p.y;',
      'const p: P = { x: a, y: b }; const s = p; return pick(s) + p.y;',
      'const p: P = { x: a, y: b }; bump(p); return p.x + p.y;',
      'let p: P = { x: a, y: b }; if (c > 0.) { p = { x: c, y: c }; } return p.x + p.y;',
    ];
    for (const body of uses) {
      const m = moduleOf(`interface P { x: f32; y: f32 }
function len(p: P): f32 { return p.x * p.y; }
function pick(p: P): f32 { return p.x; }
function bump(p: P): void { p.x += 1.; }
export function f(a: f32, b: f32, c: f32): f32 { ${body} }`);
      expect(splitLocalStructs(m)).toBe(m);
    }
  });

  it('leaves a body with a raw statement and an object that holds an emulated double', () => {
    const m = moduleOf(`interface P { x: f32 }
export function f(a: f32, b: f32, c: f32): f32 { const p: P = { x: a }; return p.x + b + c; }`);
    const raw: ModuleDecl = {
      ...m,
      funcs: m.funcs.map((f) => ({ ...f, body: [...f.body, { s: 'raw', wgsl: '', glsl: '' }] })),
    };
    expect(splitLocalStructs(raw)).toBe(raw);
    const wide = moduleOf(`interface D { d: f64 }
export function f(a: f32, b: f32, c: f32): f32 { const d: D = { d: f64(a) }; return f32(d.d) + b + c; }`);
    expect(splitLocalStructs(wide)).toBe(wide);
  });
});

describe('what splitLocalStructs leaves and how it names a part', () => {
  const i32: ShaderType = { kind: 'scalar', scalar: 'i32' };
  const reading = (body: string): ModuleDecl =>
    moduleOf(`interface P { x: f32; y: f32 }
export function f(a: f32, b: f32, c: f32): f32 { ${body} }`);

  it('gives a part no name that GLSL reserves', () => {
    const m = reading('const gl: P = { x: 1., y: 2. }; return gl.x + gl.y + a + b + c;');
    expect(localsOf(splitLocalStructs(m))).toEqual(['_gl_x', '_gl_y']);
  });

  it('leaves an object that holds an array of emulated doubles', () => {
    const m = moduleOf(`interface D { d: array<f64, 2> }
export function f(a: f32, b: f32, c: f32): f32 {
  const d: D = { d: [f64(a), f64(b)] }; return f32(d.d[0]) + c;
}`);
    expect(splitLocalStructs(m)).toBe(m);
  });

  it('leaves a variable whose initializer reads a value that can change', () => {
    const m = reading('let p: P = { x: a, y: b }; return p.x + p.y + c;');
    expect(splitLocalStructs(m)).toBe(m);
  });

  it('leaves a built construct whose arguments are not the fields', () => {
    const m = reading('const p: P = { x: 1., y: 2. }; return p.x + p.y + a + b + c;');
    const withArgs = (change: (args: readonly Expr[]) => readonly Expr[]): ModuleDecl => ({
      ...m,
      funcs: m.funcs.map((f) => ({
        ...f,
        body: f.body.map((s): Stmt => {
          if (s.s !== 'let' || s.expr.op !== 'construct') return s;
          return { ...s, expr: { ...s.expr, args: change(s.expr.args) } };
        }),
      })),
    });
    for (const change of [
      (args: readonly Expr[]) => args.slice(1),
      (args: readonly Expr[]) => [{ op: 'lit', type: i32, value: 1 } as const, args[1]!],
    ]) {
      const built = withArgs(change);
      expect(splitLocalStructs(built)).toBe(built);
    }
    expect(splitLocalStructs(m)).not.toBe(m);
  });
});

describe('foldInlinedStructs', () => {
  const source = `interface P { x: f32; y: f32 }
export function f(a: f32): f32 { return ({ x: a, y: 2. } as P).y + a; }
export function g(a: f32): f32 { return a * (1. + 2.); }`;

  it('folds a field read straight from a literal, and rewrites no other function', () => {
    const m = moduleOf(source);
    const out = foldInlinedStructs(m);
    expect(JSON.stringify(out.funcs[0]!.body)).not.toContain('"construct"');
    expect(out.funcs[1]).toBe(m.funcs[1]);
  });

  it('folds the constants of the fields through each local', () => {
    const m = moduleOf(`interface P { x: f32; y: f32 }
export function f(a: f32): f32 {
  const p: P = { x: 1., y: 2. };
  const s = p.x + p.y;
  const t = s * 2.;
  return t + a;
}`);
    expect(JSON.stringify(foldInlinedStructs(m).funcs[0]!.body)).toContain('"value":6');
  });

  it('leaves a body with a raw statement', () => {
    const m = moduleOf(source);
    const raw: ModuleDecl = {
      ...m,
      funcs: m.funcs.map((f) => ({ ...f, body: [{ s: 'raw', wgsl: '', glsl: '' }, ...f.body] })),
    };
    expect(foldInlinedStructs(raw)).toBe(raw);
  });
});

describe('splitLocalStructs after inline()', () => {
  const SOURCE = `interface Style { color: vec4; width: f32; }
function shade(s: Style, d: f32): vec4 { return s.color * smoothstep(s.width, 0., d); }`;
  const m = () =>
    fragment(
      'return shade({ color: vec4(q, 0., 1.), width: 2. }, q.x) + shade({ color: vec4(1.), width: 3. }, q.y);',
      SOURCE,
    );

  it('folds the object literals of an inlined helper away on both targets', () => {
    const opts = { plugins: [inline()] };
    for (const plugins of [
      [inline(), prune()],
      [prune(), inline()],
    ])
      expect(emitModule(m(), { plugins })).not.toContain('Style');
    for (const text of [emitModule(m(), opts), emitGlslModule(m(), 'fragment', opts)]) {
      expect(text).not.toMatch(/Style\(|: Style\b|Style _/);
      expect(text).toContain('smoothstep(2.0, 0.0, q.x)');
      expect(text).toContain('smoothstep(3.0, 0.0, q.y)');
    }
  });

  it('keeps each value', () => {
    const source = m();
    const flat = inline().transformIR!(source);
    const run = (x: ModuleDecl) =>
      (compileModule(fixpoint(x, [])).fns.fs as (q: number[]) => unknown)([0.5, 2.5]);
    expect(run(flat)).toEqual(run(source));
    expect(reflect(flat)).toEqual(reflect(source));
  });
});
