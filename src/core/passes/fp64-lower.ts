import {
  vec64StructName,
  mapType,
  BINOP_FN,
  mat64Dim,
  VEC_BINOP_FN,
} from './fp64-lower/mapping.js';
import type {
  Expr,
  Stmt,
  FuncDecl,
  ModuleDecl,
  StructDecl,
  BindingDecl,
  ConstDecl,
  ModuleVarDecl,
} from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { mapStmtExpr } from '../ir/visit.js';
import { type ShaderType, vec2fT, isF64, isVec64, isMat64, structT, typeKey } from '../ir/types.js';
import { dslError } from '../diagnostics/error.js';
import { DF64_FNS, DF64_ORDER, DF64_VEC_STRUCTS, DF64_MAT_STRUCTS } from '../fp64/df64-lib.js';
import { DF64_FNS_INT, DF64_ORDER_INT } from '../fp64/df64-int.js';
import { fnWrites } from './effects.js';

/** Which arithmetic primitives back the emulated-double (`df64`) helper functions that
 *  {@link fp64Lower} injects. Both flavours compute the same values; they differ in what a
 *  target's shader compiler is able to do to them.
 *
 *  - `'float'`: the default. Error-free transforms written in float arithmetic, protected from
 *    constant folding by a runtime guard binding, `_fp64`, that the host fills with `1.0`.
 *  - `'integer'`: the `twoSum`, `twoProd`, division and square-root leaves are written in
 *    integer bit arithmetic; the compositions above them are shared with `'float'`. A fast-math
 *    pass cannot reassociate integer operations, so the hi/lo split survives on compilers that
 *    fold the float form (Apple Metal, and the ANGLE Direct3D 11 path through FXC). No guard
 *    binding is injected, because the integer bodies never read it.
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
  readonly flavor?: Fp64Flavor;
}
import { containsF64, moduleUsesF64, helperClosure } from './fp64-lower/usage.js';
import { guardFetch, passGuard, bodyHas, guardPlan, injectGuard } from './fp64-lower/guard.js';
import type { LowerCtx } from './fp64-lower/context.js';
import { pairLit, widen, once, cheapMulDiv } from './fp64-lower/pair.js';
import { lowerExpr } from './fp64-lower/expr.js';
export { foldGuardChain, hoistGuardFetch } from './fp64-lower/guard.js';

function lowerStmt(s: Stmt, ctx: LowerCtx): Stmt {
  const walk = (x: Expr): Expr => lowerExpr(x, ctx);
  switch (s.s) {
    case 'let':
      return { ...s, expr: walk(s.expr) };
    case 'var':
      return {
        ...s,
        type: mapType(s.type),
        ...(s.init !== undefined ? { init: walk(s.init) } : {}),
      };
    case 'assign': {
      if (isVec64(s.target.type) && !isVec64(s.expr.type)) {
        throw dslError(
          'SD0041',
          `assign of ${typeKey(s.expr.type)} to a ${typeKey(s.target.type)} target`,
        );
      }
      if (isF64(s.target.type) && !isF64(s.expr.type)) {
        const value =
          s.expr.type.kind === 'scalar' && s.expr.type.scalar === 'f32'
            ? widen(walk(s.expr))
            : (() => {
                throw dslError('SD0041', `assign of ${typeKey(s.expr.type)} to an f64 target`);
              })();
        return { s: 'assign', target: walk(s.target), expr: value };
      }
      return { ...s, target: walk(s.target), expr: walk(s.expr) };
    }
    case 'call':
      return { ...s, expr: walk(s.expr) };
    case 'assignOp': {
      if (isVec64(s.target.type)) {
        const n = s.target.type.n;
        const op = VEC_BINOP_FN[s.bop];
        if (op === undefined)
          throw dslError('SD0041', `compound assign '${s.bop}=' on ${typeKey(s.target.type)}`);
        const target = lowerExpr(s.target, ctx);
        ctx.used.add(`df64_v${n}_${op}`);
        const rhs = isVec64(s.expr.type)
          ? lowerExpr(s.expr, ctx)
          : (() => {
              throw dslError('SD0041', `'${s.bop}=' of ${typeKey(s.expr.type)} on vec64`);
            })();
        return {
          s: 'assign',
          target,
          expr: {
            op: 'call',
            type: structT(vec64StructName(n)),
            fn: `df64_v${n}_${op}`,
            args: [target, rhs],
          },
        };
      }
      if (isF64(s.target.type)) {
        const fnName = BINOP_FN[s.bop];
        if (fnName === undefined) throw dslError('SD0041', `compound assign '${s.bop}=' on f64`);
        const target = walk(s.target);
        const rhs = once(() =>
          isF64(s.expr.type)
            ? walk(s.expr)
            : s.expr.type.kind === 'scalar' && s.expr.type.scalar === 'f32'
              ? widen(walk(s.expr))
              : (() => {
                  throw dslError('SD0041', `'${s.bop}=' of ${typeKey(s.expr.type)} on f64`);
                })(),
        );
        if (s.bop === '*' || s.bop === '/') {
          const cheap = cheapMulDiv(s.bop, s.target, s.expr, ctx, () => target, rhs);
          if (cheap !== undefined) return { s: 'assign', target, expr: cheap };
        }
        ctx.used.add(fnName);
        return {
          s: 'assign',
          target,
          expr: { op: 'call', type: vec2fT, fn: fnName, args: [target, rhs()] },
        };
      }
      return { ...s, target: walk(s.target), expr: walk(s.expr) };
    }
    case 'return':
      return s.expr !== undefined ? { ...s, expr: walk(s.expr) } : s;
    case 'if':
      return {
        ...s,
        arms: s.arms.map((arm) => ({
          cond: walk(arm.cond),
          body: arm.body.map((b) => lowerStmt(b, ctx)),
        })),
        ...(s.elseBody ? { elseBody: s.elseBody.map((b) => lowerStmt(b, ctx)) } : {}),
      };
    case 'for':
      return {
        ...s,
        init: lowerStmt(s.init, ctx),
        cond: walk(s.cond),
        update: lowerStmt(s.update, ctx),
        body: s.body.map((b) => lowerStmt(b, ctx)),
      };
    case 'switch':
      return {
        ...s,
        scrut: walk(s.scrut),
        cases: s.cases.map((c) => ({ ...c, body: c.body.map((b) => lowerStmt(b, ctx)) })),
        ...(s.defaultBody ? { defaultBody: s.defaultBody.map((b) => lowerStmt(b, ctx)) } : {}),
      };
    case 'break':
    case 'continue':
    case 'discard':
    case 'placeholder':
    case 'raw':
      return s;
  }
}

/** Rewrite every f64 value in a module into its two-f32 emulation, so that no backend has to
 *  spell the type. An f64 scalar becomes a `vec2<f32>` holding a (hi, lo) pair, `vecN<f64>`
 *  becomes a `DF64VecN` struct of two `vecN<f32>` planes, `matNxN<f64>` becomes a `DF64MatN`
 *  struct, and the arithmetic, comparisons and supported builtins over them become calls to
 *  injected `df64_*` helper functions, which are appended to the module's funcs. A module with
 *  no f64 anywhere is returned as the same object.
 *
 *  Supported on f64 operands: `+ - * /`, negation, the six comparisons, `sqrt`, `abs`, `min`,
 *  `max`, `mix` (with an f32 interpolant), `floor`, `fract`, `sin`, `cos`, widening from f32 and
 *  narrowing to f32. On `vecN<f64>` additionally `dot`, `length`, `distance`, `normalize` and
 *  the componentwise forms of the list above; on `matNxN<f64>`, `*` and `transpose`. Any other
 *  builtin on an f64 operand throws; narrow the operand to f32 first when you need one.
 *
 *  Two kinds of multiply take a cheaper form. `x * x`, when `x` has no side effect, is
 *  `df64_sqr(x)`, the multiply specialised to one operand. A multiply by a power-of-two
 *  literal, or a divide by such a literal, scales the two words of the pair by an f32 literal,
 *  which is exact barring overflow and underflow. A scale that can grow the value (|s| > 1)
 *  is taken only when `x` is computed at run time, so that WGSL never evaluates a constant
 *  that overflows while it creates the shader; a constant `x` keeps the general multiply.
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
  const REG_FNS = integer ? DF64_FNS_INT : DF64_FNS;
  const REG_ORDER = integer ? DF64_ORDER_INT : DF64_ORDER;

  for (const f of m.funcs) {
    if (f.name.startsWith('df64_')) throw dslError('SD0043', `fn '${f.name}'`);
  }
  for (const st of m.structs) {
    if (st.name.startsWith('DF64Vec') || st.name.startsWith('DF64Mat'))
      throw dslError('SD0043', `struct '${st.name}'`);
  }

  const ctx: LowerCtx = {
    used: new Set(),
    vecWidths: new Set(),
    matWidths: new Set(),
    writes: fnWrites(m),
    runtimeNames: new Map(
      [...m.bindings, ...(m.vars ?? [])].map((d) => [d.name, typeKey(mapType(d.type))]),
    ),
    constTypes: new Set(m.consts.map((c) => typeKey(mapType(c.type)))),
    fnNames: new Set(m.funcs.map((f) => f.name)),
  };
  const recordWidths = (t: ShaderType): void => {
    if (isVec64(t)) ctx.vecWidths.add(t.n);
    // A mat width forces its vec width — DF64MatN nests DF64VecN columns.
    else if (isMat64(t)) {
      const n = mat64Dim(t);
      ctx.matWidths.add(n);
      ctx.vecWidths.add(n);
    } else if (t.kind === 'array') recordWidths(t.elem);
  };

  const consts: ConstDecl[] = m.consts.map((c) => {
    if (!containsF64(c.type)) return c;
    recordWidths(c.type);
    const valueExpr = c.valueExpr !== undefined ? lowerExpr(c.valueExpr, ctx) : pairLit(c.cpuValue);
    return { name: c.name, type: mapType(c.type), wgslValue: 0, cpuValue: 0, valueExpr };
  });

  const structs: StructDecl[] = m.structs.map((s) => {
    if (!s.fields.some((f) => containsF64(f.type))) return s;
    return {
      ...s,
      fields: s.fields.map((f) => {
        if (!containsF64(f.type)) return f;
        if (f.location !== undefined) throw dslError('SD0044', `${s.name}.${f.name}`);
        recordWidths(f.type);
        return { ...f, type: mapType(f.type) };
      }),
    };
  });

  const bindings: BindingDecl[] = m.bindings.map((b) => {
    if (!containsF64(b.type)) return b;
    recordWidths(b.type);
    return { ...b, type: mapType(b.type) };
  });

  const vars: ModuleVarDecl[] | undefined = m.vars?.map((v) => {
    if (!containsF64(v.type)) return v;
    recordWidths(v.type);
    return {
      ...v,
      type: mapType(v.type),
      ...(v.init !== undefined ? { init: lowerExpr(v.init, ctx) } : {}),
    };
  });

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
      recordWidths(p.type);
      return { ...p, type: mapType(p.type) };
    });
    let ret = f.ret;
    if (containsF64(f.ret)) {
      if (stage !== undefined) throw dslError('SD0044', `${stage} entry '${f.name}' return`);
      recordWidths(f.ret);
      ret = mapType(f.ret);
    }
    const body = f.body.map((s) => lowerStmt(s, ctx));
    return { ...f, params, ret, body };
  });

  for (const n of [2, 3, 4] as const) {
    if (ctx.vecWidths.has(n)) structs.push(DF64_VEC_STRUCTS.get(n)!);
  }
  for (const n of [2, 3, 4] as const) {
    if (ctx.matWidths.has(n)) structs.push(DF64_MAT_STRUCTS.get(n)!);
  }

  const plan = guardPlan(REG_ORDER);
  const helpers = helperClosure(ctx.used, REG_FNS, REG_ORDER).map((d) => ({
    ...plan.helpers.get(d.name)!,
    opaque: true,
  }));
  // Why: Tint and Dawn drop a binding the shader never reads from a `layout: 'auto'` bind-group layout,
  // and the bind group then no longer matches (a draw that does nothing on D3D12 with NVIDIA).
  if (helpers.some((d) => plan.users.has(d.name))) injectGuard(bindings);
  const threaded = funcs.map((f) =>
    bodyHas(f, (x) => x.op === 'call' && plan.users.has(x.fn))
      ? {
          ...f,
          body: f.body.map((s) => mapStmtExpr(s, (e) => passGuard(e, plan.users, guardFetch()))),
        }
      : f,
  );
  const guardedConsts = consts.map((c) =>
    c.valueExpr === undefined
      ? c
      : { ...c, valueExpr: passGuard(c.valueExpr, plan.users, guardFetch()) },
  );

  return {
    ...m,
    consts: guardedConsts,
    structs,
    bindings,
    ...(vars !== undefined ? { vars } : {}),
    funcs: [...threaded, ...helpers],
  };
}
