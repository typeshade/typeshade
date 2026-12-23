import { mapType } from './fp64-lower/mapping.js';
import type {
  FuncDecl,
  ModuleDecl,
  StructDecl,
  BindingDecl,
  ConstDecl,
  Expr,
  ModuleVarDecl,
} from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { mapStmtExpr } from '../ir/visit.js';
import { isVec64, typeKey } from '../ir/types.js';
import { dslError } from '../diagnostics/error.js';
import { DF64_VEC_STRUCTS, WIDTHS } from '../fp64/df64-lib/vector-types.js';
import { pairMatStruct } from '../fp64/df64-lib/matrix.js';
import { fnWrites } from './effects.js';
import { freshTemp, namesVisibleIn, tempCounter } from './fresh-names.js';

/** Which arithmetic primitives back the emulated-double (`df64`) helper functions that
 *  {@link fp64Lower} injects. Both flavours compute the same values to the precision of the pair;
 *  they differ in what a target's shader compiler is able to do to them.
 *
 *  - `'float'`: the default. Error-free transforms written in float arithmetic, protected from
 *    constant folding by a runtime guard binding, `_fp64`, that the host fills with `1.0`.
 *  - `'integer'`: each sum, product, quotient, square root and dot product is computed in integer
 *    fixed point and rounded once to the pair; the functions above them are shared with
 *    `'float'`. A fast-math pass cannot reassociate integer operations, so the hi/lo split
 *    survives on compilers that fold the float form (Apple Metal, and the ANGLE Direct3D 11 path
 *    through FXC). No guard binding is injected, because the integer bodies never read it.
 *
 *  Choose `'integer'` when a target's compiler folds the float primitives. The symptom is
 *  emulated-double results degrading to f32 precision on one platform while every other target
 *  is fine. {@link recommendFp64Flavor} picks a flavour from a device's adapter or renderer
 *  information.
 *
 *  Exported from `typeshade`.
 */
export type Fp64Flavor = 'float' | 'integer';

/** Options for {@link fp64Lower}.
 *
 *  Exported from `typeshade`.
 */
export interface Fp64LowerOptions {
  /** Which primitives back the injected `df64_*` helper functions. Omitting it selects
   *  `'float'`; see {@link Fp64Flavor} for when `'integer'` is the right choice. */
  readonly flavor?: Fp64Flavor | undefined;
}
import { containsF64, exprHasF64, moduleUsesF64 } from './fp64-lower/usage.js';
import { guardFetch, passGuard, bodyHas, injectGuard } from './fp64-lower/guard.js';
import { FLOAT_HELPERS, INTEGER_HELPERS } from './fp64-lower/helpers.js';
import { settledNames } from './fp64-lower/settled-names.js';
import { recordShapes, type LowerCtx } from './fp64-lower/context.js';
import { pairLit } from './fp64-lower/pair.js';
import { lowerExpr } from './fp64-lower/expr.js';
import { lowerStmt } from './fp64-lower/stmt.js';
import { unroundedNames } from './fp64-lower/unrounded-names.js';
export { foldGuardChain, hoistGuardFetch } from './fp64-lower/guard.js';

const WORDS = '_f64w';

/** Rewrite every f64 value in a module into its two-f32 emulation, so that no backend has to
 *  spell the type. An f64 scalar becomes a `vec2<f32>` holding a (hi, lo) pair, `vecN<f64>`
 *  becomes a `DF64VecN` struct of two `vecN<f32>` planes, `matNxN<f64>` becomes a `DF64MatN`
 *  struct, and the arithmetic, comparisons and supported builtins over them become calls to
 *  injected `df64_*` helper functions, which are appended to the module's funcs. A module with
 *  no f64 anywhere is returned as the same object.
 *
 *  An f64 operand takes the operators, the comparisons, the math builtins, the derivatives and
 *  the scalar conversions of an f32, and `vecN<f64>` and `matNxN<f64>` take those of their f32
 *  forms. A builtin that reads the bits or the format of an f32 throws, and so does a subgroup
 *  operation; narrow the operand to f32 first when you need one.
 *
 *  Three kinds of multiply take a cheaper form. `x * x`, when `x` has no side effect, is
 *  `df64_sqr(x)`, the multiply specialised to one operand. On the `'float'` flavour a product
 *  that is a term of a `+` or a `-` leaves its last rounding to the sum: `a * b + c` is
 *  `df64_sum(df64_product(a, b), c)`. A local that holds only such products, and that only sums
 *  read, holds them unrounded too. A multiply by a power-of-two literal, or a divide by such a
 *  literal, scales the two words of the pair by an f32 literal, which is exact barring overflow
 *  and underflow. A scale that can grow the value (|s| > 1) is two f32 multiplies where it is an
 *  operand of `+ - * /` and `x` is computed at run time. Elsewhere it is a call of `df64_scale`,
 *  which gives an infinity the low word 0, and which WGSL never evaluates while it creates the
 *  shader, where a constant that overflows is an error.
 *
 *  When an injected helper reads the runtime guard, the pass also declares the `_fp64` guard
 *  binding at group 0, first index past the module's own group-0 bindings. Declare
 *  {@link fp64Guard} in the module to pin that slot yourself. The host writes `1.0` into it.
 *  Those helpers take the guard as a trailing `_fp64_g: f32` parameter rather than fetching
 *  it themselves, and every call of one from the module's own functions passes the texel
 *  fetch as that argument. The emit functions then read it once per function, into a `let`
 *  named `_fp64_g` at the top of the body, after the optimizer has run.
 *
 *  The emit functions run this pass for you; pass `fp64Flavor` in {@link EmitOptions} to select
 *  the flavour there. Call it directly when you want to inspect the lowered module.
 *
 *  Exported from `typeshade`.
 *
 *  @param m - the module to lower.
 *  @param opts - `flavor` selects which primitives back the helpers; see {@link Fp64Flavor}.
 *  @returns a new module with its f64 declarations and bodies rewritten and the helper functions
 *    appended, or `m` itself when it contains no f64.
 *  @throws SD0041 for an operation on f64 operands that has no emulation.
 *  @throws SD0042 when the module declares a `_fp64` binding whose type differs from the guard's.
 *  @throws SD0043 when the module declares a function named `df64_*` or a struct named
 *    `DF64Vec*` or `DF64Mat*`; those names are reserved for the injected helpers.
 *  @throws SD0044 for an f64 in an interpolated `@location` struct field, a fragment input, or a
 *    stage entry's return value; interpolating a (hi, lo) pair is numerically wrong.
 *
 *  @example
 *  ```ts
 *  import { fp64Lower } from 'typeshade'
 *
 *  // authored: a ModuleDecl whose functions use f64
 *  const lowered = fp64Lower(authored, { flavor: 'integer' })
 *  // lowered.funcs ends with the df64_* helpers the module needs
 *  ```
 */
export function fp64Lower(m: ModuleDecl, opts?: Fp64LowerOptions): ModuleDecl {
  if (!moduleUsesF64(m)) return m;
  const integer = opts?.flavor === 'integer';
  const library = integer ? INTEGER_HELPERS : FLOAT_HELPERS;

  for (const f of m.funcs) {
    if (f.name.startsWith('df64_')) throw dslError('SD0043', `fn '${f.name}'`);
  }
  for (const st of m.structs) {
    if (st.name.startsWith('DF64Vec') || st.name.startsWith('DF64Mat'))
      throw dslError('SD0043', `struct '${st.name}'`);
  }

  const declared = new Map(m.funcs.map((f) => [f.name, f]));
  const ctx: LowerCtx = {
    used: new Set(),
    vecWidths: new Set(),
    matShapes: new Map(),
    writes: fnWrites(m),
    runtimeNames: new Map(
      [...m.bindings, ...(m.vars ?? [])].map((d) => [d.name, typeKey(mapType(d.type))]),
    ),
    constTypes: new Set(m.consts.map((c) => typeKey(mapType(c.type)))),
    fnNames: new Set(declared.keys()),
    settlesLoads: !integer,
    computed: new Set(),
    settledWrites: new Set(),
    joinsProducts: !integer,
    unrounded: new Set(),
    fresh: () => {
      throw new Error('a module-scope expression writes no lane');
    },
  };
  const consts: ConstDecl[] = m.consts.map((c) => {
    if (!containsF64(c.type) && !(c.valueExpr && exprHasF64(c.valueExpr))) return c;
    recordShapes(c.type, ctx);
    const valueExpr = c.valueExpr !== undefined ? lowerExpr(c.valueExpr, ctx) : pairLit(c.cpuValue);
    return {
      name: c.name,
      type: mapType(c.type),
      wgslValue: 0,
      cpuValue: 0,
      valueExpr,
    };
  });

  const structs: StructDecl[] = m.structs.map((s) => {
    if (!s.fields.some((f) => containsF64(f.type))) return s;
    return {
      ...s,
      fields: s.fields.map((f) => {
        if (!containsF64(f.type)) return f;
        if (f.location !== undefined) throw dslError('SD0044', `${s.name}.${f.name}`);
        recordShapes(f.type, ctx);
        return { ...f, type: mapType(f.type) };
      }),
    };
  });

  const bindings: BindingDecl[] = m.bindings.map((b) => {
    if (!containsF64(b.type)) return b;
    recordShapes(b.type, ctx);
    return { ...b, type: mapType(b.type) };
  });

  const vars: ModuleVarDecl[] | undefined = m.vars?.map((v) => {
    if (!containsF64(v.type) && !(v.init && exprHasF64(v.init))) return v;
    recordShapes(v.type, ctx);
    return {
      ...v,
      type: mapType(v.type),
      ...(v.init !== undefined ? { init: lowerExpr(v.init, ctx) } : {}),
    };
  });

  const moduleNames = new Set(ctx.runtimeNames.keys());
  const funcs: FuncDecl[] = m.funcs.map((f) => {
    const stage = stageOf(f);
    const params = f.params.map((p) => {
      if (!containsF64(p.type)) return p;
      if (stage === 'fragment' && p.location !== undefined)
        throw dslError('SD0044', `fragment input '${p.name}'`);
      if (p.location !== undefined && isVec64(p.type))
        throw dslError(
          'SD0041',
          `vec64 vertex attribute '${p.name}' — pass hi/lo as two vecN<f32> @locations and rebuild lanes with f64FromParts`,
        );
      recordShapes(p.type, ctx);
      return { ...p, type: mapType(p.type) };
    });
    let ret = f.ret;
    if (containsF64(f.ret)) {
      if (stage !== undefined) throw dslError('SD0044', `${stage} entry '${f.name}' return`);
      recordShapes(f.ret, ctx);
      ret = mapType(f.ret);
    }
    const names = namesVisibleIn(m, f);
    const temps = tempCounter([WORDS], names, names);
    const inFunction = {
      ...ctx,
      ...(ctx.settlesLoads ? settledNames(f, declared, moduleNames) : {}),
      ...(ctx.joinsProducts ? { unrounded: unroundedNames(f, moduleNames) } : {}),
      fresh: () => freshTemp(WORDS, temps),
    };
    const body = f.body.flatMap((s) => lowerStmt(s, inFunction));
    return { ...f, params, ret, body };
  });

  for (const n of WIDTHS) if (ctx.vecWidths.has(n)) structs.push(DF64_VEC_STRUCTS.get(n)!);
  for (const [, shape] of [...ctx.matShapes].sort()) structs.push(pairMatStruct(shape));

  const helpers = library.closure(ctx.used);
  // Why: Tint and Dawn drop a binding the shader never reads from a `layout: 'auto'` bind-group layout,
  // and the bind group then no longer matches (a draw that does nothing on D3D12 with NVIDIA).
  if (helpers.some((d) => library.guarded(d.name))) injectGuard(bindings);
  const withGuard = (e: Expr): Expr => passGuard(e, library.guarded, guardFetch());
  const threaded = funcs.map((f) =>
    bodyHas(f, (x) => x.op === 'call' && library.guarded(x.fn))
      ? {
          ...f,
          body: f.body.map((s) => mapStmtExpr(s, withGuard)),
        }
      : f,
  );
  return {
    ...m,
    consts: consts.map((c) => (c.valueExpr ? { ...c, valueExpr: withGuard(c.valueExpr) } : c)),
    structs,
    bindings,
    ...(vars && { vars: vars.map((v) => (v.init ? { ...v, init: withGuard(v.init) } : v)) }),
    funcs: [...threaded, ...helpers],
  };
}
