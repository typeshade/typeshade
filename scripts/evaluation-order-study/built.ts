import { compile } from '../../src/compiler/ts/compile.js';
import { compileModuleJs } from '../../src/core/cpu-codegen.js';
import { emitGlslModule } from '../../src/core/backends/glsl.js';
import { emitModule } from '../../src/core/backends/wgsl.js';
import { inline } from '../../src/emit-prod.js';
import type { Expr, ModuleDecl, Stmt } from '../../src/core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../src/core/ir/visit.js';
import { compileModule } from '../../src/core/oracle.js';
import { grad } from '../../src/core/passes/grad.js';

export interface BuiltCase {
  readonly issue: number;
  readonly form: string;
  readonly want: string;
  readonly run: () => Record<string, string | number> | Promise<Record<string, string | number>>;
  readonly compiles?: true;
  readonly texts?: () => { readonly wgsl: string; readonly fragment: string; readonly x: number };
}

const HEAD = '"use typeshade";\n';

function taken(source: string): ModuleDecl {
  const result = compile(HEAD + source);
  const error = result.diagnostics.find((d) => d.category === 'error');
  if (error !== undefined) throw new Error(`refused: ${error.code} ${error.message}`);
  return result.module;
}

function rewritten(m: ModuleDecl, fn: string, change: (e: Expr) => Expr): ModuleDecl {
  const deep = (e: Expr): Expr => change(mapChildren(e, deep));
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, deep, stmt);
  return {
    ...m,
    funcs: m.funcs.map((f) => (f.name === fn ? { ...f, body: f.body.map(stmt) } : f)),
  };
}

const engines = (m: ModuleDecl, ...args: number[]): Record<string, string | number> => ({
  tree: (compileModule(m, { precision: 'f32' }).fns['t'] as (...a: unknown[]) => number)(...args),
  js: (compileModuleJs(m, { precision: 'f32' }).fns['t'] as (...a: unknown[]) => number)(...args),
});

const DRAW =
  '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(t(uv.x), 0., 0., 1.); }\n';

const INLINED = `function op(o: f32 | undefined): f32 { return o ?? 5.; }
export function t(x: f32): f32 { let k = 0.;
  const up = (z: f32): f32 => { k += 1.; return k; };
  let r = 0.;
  for (let i = 0; i < 9; i += i32(op(up(0.)))) { r += 1.; }
  return r; }
${DRAW}`;

const SPIN = `declare const cnt: storage<atomic<u32>, "read_write">;
declare const outp: storage<f32[], "read_write">;
function rf(): u32 { return atomicLoad(cnt); }
@compute([1]) export function main(id: builtin<"global_invocation_id">): void { while (rf() == 0) {} outp[id.x] = 1.; }
`;

const DERIVED = `class U { k: f32; }
declare const u: uniform<U>;
function A(x: f32): f32 { return x * 2.; }
function C(x: f32): f32 { return x + 3.; }
function E(x: f32): f32 { return dpdx(x); }
function G(x: f32): f32 { return x; }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const h = uv.x > 0.5 ? A : C;
  const d = u.k > 0.5 ? E : G;
  let n = uv.x; if (u.k > 3.) { n = 2.; }
  n = h(d(n));
  return vec4(n);
}
`;

const COMPOUND = `let g: f32 = 0.;
function wi(): i32 { g += 1.; return 0; }
export function t(x: f32): f32 { let xs: array<f32, 4> = [0., 0., 0., 0.]; xs[3] += 5.; if (x > 100.) { return f32(wi()); } return g; }
`;

const VECTOR = `let g: f32 = 0.;
function wc(): vec2b { g += 1.; return vec2(g, g) > vec2(5., 5.); }
export function t(x: f32): f32 {
  const v = select(vec2(g, g), vec2(x, x), vec2(x, x) > vec2(77., 77.));
  if (x > 100.) { return select(vec2(1.), vec2(2.), wc()).x; } return v.x; }
${DRAW}`;

const ADJOINTS = `interface A { v: f32 }
declare const buf: storage<array<f32>, "read_write">;
declare const sum: storage<array<f32>, "read_write">;
function plain(v: f32): f32 { return v * v; }
function other(v: f32): f32 { return v * v; }
function next(): f32 { buf[0] = buf[0] + 1.; return buf[0]; }
function clear(): void { sum[0] = 0.; }
function hk(v: f32): f32 { return v * plain(2.) * v; }
export function setting(v: f32, dy: f32): A { buf[0] = 7.; return { v: 2. * v * dy }; }
export function reading(v: f32, dy: f32): A { return { v: 2. * v * dy * buf[0] / 3. }; }
export function adding(v: f32, dy: f32): A { sum[0] = sum[0] + dy; return { v: 2. * v * dy }; }
`;

function adjoint(body: string, custom: Record<string, string>): Record<string, string | number> {
  const m = taken(`${ADJOINTS}export function f(x: f32, k: f32): f32 { ${body} }\n`);
  const d = grad(m, 'f', ['x'], { mode: 'reverse', custom });
  const cpu = compileModule(d.module);
  cpu.setBinding('buf', [3]);
  cpu.setBinding('sum', [0]);
  return { tree: (cpu.fns[d.name]!(1.3, 2, 1) as unknown as { x: number }).x };
}

const inlinedTexts = (): { wgsl: string; fragment: string; x: number } => {
  const m = taken(INLINED);
  return {
    wgsl: emitModule(m, { plugins: [inline()] }),
    fragment: emitGlslModule(m, 'fragment', { plugins: [inline()] }),
    x: 3,
  };
};

const vectorModule = (): ModuleDecl => {
  const m = taken(VECTOR);
  let call: Expr | undefined;
  rewritten(m, 't', (e) => {
    if (e.op === 'call' && e.fn === 'wc') call = e;
    return e;
  });
  const conditions = new Set<Expr>();
  return rewritten(m, 't', (e) => {
    if (e.op !== 'select' || e.cond.type.kind !== 'vec' || e.cond.op !== 'compare') return e;
    conditions.add(e);
    return { ...e, cond: call! };
  });
};

export const BUILT: readonly BuiltCase[] = [
  {
    issue: 3055,
    form: 'inline() of an update that calls a writer',
    want: '4',
    run: () => engines(taken(INLINED), 3),
    texts: inlinedTexts,
  },
  {
    issue: 3058,
    form: 'xs[wi()] += 5 of a module built by hand',
    want: '1',
    run: () => {
      const m = taken(COMPOUND);
      const idx: Expr = { op: 'call', type: { kind: 'scalar', scalar: 'i32' }, fn: 'wi', args: [] };
      return engines(
        rewritten(m, 't', (e) =>
          e.op === 'index' && e.idx.op === 'lit' && e.idx.value === 3 ? { ...e, idx } : e,
        ),
        3,
      );
    },
  },
  {
    issue: 3063,
    form: 'a spin loop over a helper that reads an atomic',
    want: 'reads in the loop',
    run: () => {
      const wgsl = emitModule(taken(SPIN));
      const loop = wgsl.slice(wgsl.indexOf('fn main'));
      const ahead = /let \w+ = [^;]*(rf\(\)|atomicLoad)[^;]*;\s*(for|loop|while)/.test(loop);
      return { WGSL: ahead ? 'reads once, ahead of the loop' : 'reads in the loop' };
    },
  },
  {
    issue: 3115,
    form: 'a vector select whose condition writes what an arm reads, built by hand',
    want: '1',
    run: () => ({ ...engines(vectorModule(), 3) }),
    texts: () => {
      const m = vectorModule();
      return { wgsl: emitModule(m), fragment: emitGlslModule(m, 'fragment'), x: 3 };
    },
  },
  {
    issue: 3184,
    form: 'row 1: an adjoint reads what another writes',
    want: '22.278',
    run: () =>
      adjoint('const a = other(x); const b = plain(a); return b * a;', {
        plain: 'setting',
        other: 'reading',
      }),
  },
  {
    issue: 3184,
    form: 'row 2: an adjoint of a call that never runs backward',
    want: '41.6',
    run: () => adjoint('const a = hk(x); const b = next(); return a * b;', { plain: 'reading' }),
  },
  {
    issue: 3184,
    form: 'row 3: a write on another branch',
    want: '2.6',
    run: () =>
      adjoint('let y = x; if (k > 5.) { y = plain(x); } else { const t = next(); } return y * y;', {
        plain: 'reading',
      }),
  },
  {
    issue: 3184,
    form: 'row 4: an adjoint that adds, beside a clear',
    want: '8.788',
    run: () => adjoint('const b = plain(x); clear(); return b * b;', { plain: 'adding' }),
  },
  {
    issue: 3184,
    form: 'row 5: an adjoint that sets, beside a read',
    want: '2.6',
    run: () => adjoint('return plain(x) + buf[0];', { plain: 'setting' }),
  },
  {
    issue: 3241,
    form: "inline({ opaque: 'all' }) of x ** 0",
    want: 'the helper stays',
    run: () => {
      const m = taken('export function m(x: f32): f32 { return f32(5 / i32(x ** 0. - 1.)); }\n');
      const wgsl = emitModule(m, { plugins: [inline({ opaque: 'all' })] });
      return { WGSL: wgsl.includes('_pow_zero') ? 'the helper stays' : 'a constant expression' };
    },
  },
  {
    issue: 3065,
    compiles: true,
    form: 'a derivative in the argument of a held call',
    want: 'Tint takes it',
    run: () => ({ emitted: 'Tint takes it' }),
    texts: () => {
      const r = compile(HEAD + DERIVED);
      return { wgsl: r.wgsl!, fragment: r.glsl!.fragment, x: 0.25 };
    },
  },
];
