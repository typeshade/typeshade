// ═══ Shader DSL — the f32 oracle mode (X-GIS #2426, direction record D2.2) ═══
//
// The CPU oracle evaluates in f64 and says so (oracle.ts:20-38). That is the right default —
// it is the ALGEBRA oracle, the reference an implementation is checked against — but it means
// every GPU parity gate has to carry a tolerance wide enough to absorb f32 rounding, and a
// tolerance that wide cannot tell a real algorithmic error from the target's own precision.
//
// This pass makes the SAME IR evaluate as a correctly-rounding f32 machine: every f32-typed
// expression that computes a value is wrapped in `__fround`, so the f64 tree-walk rounds after
// each operation exactly as the GPU does. Overflow to ±Infinity comes for free from
// `Math.fround`.
//
// It runs on the CPU engines only — `compileModule(m, { precision: 'f32' })` and its codegen
// twin — and never before a WGSL/GLSL writer, which would reject `__fround` as unknown.

import type { ConstDecl, Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { mapStmtExpr } from '../ir/visit.js';
import { mapExpr, mapStmt } from './opt/ir-transform.js';

/** f32 scalar or a vector of f32 — the values the GPU rounds and the host does not. */
const isF32ish = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar === 'f32') || (t.kind === 'vec' && t.elem === 'f32');

const narrowsMatrix = (e: Expr): boolean =>
  e.op === 'construct' &&
  e.type.kind === 'mat' &&
  e.type.elem === 'f32' &&
  e.args.some((a) => a.type.kind === 'mat' && a.type.elem === 'f64');

/** The forms that COMPUTE an f32 value, and therefore need rounding after the fact.
 *
 *  What is missing from this list matters more than what is in it. `varref`, `member` and
 *  `index` all read STORAGE, and storage only ever receives an already-rounded value, because
 *  every `let` initialiser, `var` initialiser and assignment right-hand side is itself one of
 *  the forms below. Rounding a read would be redundant — and worse than redundant: `mapStmt`
 *  rewrites assignment TARGETS too (ir-transform.ts), so wrapping those three would produce
 *  `__fround(x) = …`, which is not an lvalue. None of the forms here can appear as a target,
 *  so the rule needs no special case for assignment, with one exception it handles by name: a
 *  `param` the function takes by reference (`mode: 'inout'`) IS storage, the caller's variable,
 *  and the function writes through it (`n += k` in a local function that writes a variable of
 *  the function around it, Rule 8.17). It is read the way `varref` is, unwrapped, which is also
 *  the right value: what the caller's variable holds was rounded when it was stored. A
 *  parameter taken by value cannot be a target (the `ReadonlyNode` contract makes
 *  `p.x.assign(…)` a tsc error, and the TypeScript front end refuses the write).
 *
 *  `lit` and `param` are the two the seven copy-pasted `froundWrap`s this pass replaces all
 *  missed: an f32 parameter arrives from JS as an f64 double, and an f32 literal need not be
 *  representable in f32. */
const COMPUTES_VALUE = new Set([
  'binop',
  'unop',
  'call',
  'select',
  'construct',
  'matchExpr',
  'lit',
  'param',
  'constref',
  'overrideref',
]);

/** Rewrite `m` so its f32 arithmetic rounds to f32 after every operation. Idempotent. */
export function froundF32(m: ModuleDecl): ModuleDecl {
  const declared = new Set(m.funcs.map((f) => f.name));
  // A module constant whose value is an expression (a builtin call the compiler leaves to the
  // target, a vector or an array literal) computes on the CPU as a function body does: each
  // `f32` operation rounds, and an `f32` constant it reads is read rounded. Without this the
  // expression ran in `f64` on unrounded operands, so `const S: f32 = sin(X)` and `sin(X)` in
  // a function gave different bits, and the GPU, which reads `X` as an `f32`, agreed with the
  // function.
  const constant = rounding(undefined, declared);
  return {
    ...m,
    consts: m.consts.map((c): ConstDecl =>
      c.valueExpr === undefined ? c : { ...c, valueExpr: mapExpr(c.valueExpr, constant) },
    ),
    vars: m.vars?.map((v) => (v.init ? { ...v, init: mapExpr(v.init, constant) } : v)),
    funcs: m.funcs.map((fn): FuncDecl => {
      const f = rounding(fn, declared);
      return { ...fn, body: fn.body.map((s) => mapStmt(compoundRounds(s), f)) };
    }),
  };
}

/** `s` with each compound assignment to an f32 value (`x += y`) spelled out as `x = x + y`, so
 *  the sum is an expression the rounding below wraps. A compound assignment computes its value
 *  inside the statement, which no expression rewrite sees, so without this `s += x` stayed an
 *  f64 sum in `'f32'` precision. The target is read twice, which on the CPU changes nothing:
 *  the front end hoists a call that writes out of an expression (Rule 7.9), so an index or a
 *  member path reads the same value both times. */
function compoundRounds(s: Stmt): Stmt {
  const inner = mapStmtExpr(s, (e) => e, compoundRounds);
  if (inner.s !== 'assignOp' || !isF32ish(inner.target.type)) return inner;
  return {
    s: 'assign',
    target: inner.target,
    expr: { op: 'binop', type: inner.target.type, bop: inner.bop, a: inner.target, b: inner.expr },
    ...(inner.span !== undefined ? { span: inner.span } : {}),
  };
}

/** The rewrite for one function's body, which knows the parameters it takes by reference and
 *  the names of the functions the module declares; with no function, the rewrite for a module
 *  constant's expression, which has no parameter. */
function rounding(fn: FuncDecl | undefined, declared: ReadonlySet<string>): (e: Expr) => Expr {
  const byRef = new Set((fn?.params ?? []).flatMap((p) => (p.mode === 'inout' ? [p.name] : [])));
  // The rounding step, and not a call of a function the module declares under its name: a
  // call the front end resolved to a declaration carries `declRef` (Rule 9.5), and the CPU
  // engines route it to that function (`callKind` in `cpu-codegen.ts`, `evalExpr` in
  // `oracle.ts`). Reading the name alone dropped such a call and kept its argument.
  const isRounding = (c: Expr): boolean =>
    c.op === 'call' && c.fn === '__fround' && !(c.declRef !== undefined && declared.has(c.fn));
  return (e: Expr): Expr => {
    // `mapExpr` rewrites BOTTOM-UP, so on a second application an existing wrapper's argument
    // is re-wrapped before the wrapper itself is seen. Collapsing `__fround(__fround(x))` here
    // — where the inner one has just been re-created — is what makes the pass exactly
    // idempotent instead of merely value-idempotent (fround(fround(x)) === fround(x), but an
    // IR that grows on every application is a footgun).
    if (e.op === 'call' && isRounding(e)) {
      const inner = e.args[0];
      return inner !== undefined && isRounding(inner) ? inner : e;
    }
    if (!narrowsMatrix(e) && !(isF32ish(e.type) && COMPUTES_VALUE.has(e.op))) return e;
    if (e.op === 'param' && byRef.has(e.name)) return e;
    return { op: 'call', type: e.type, fn: '__fround', args: [e] };
  };
}
