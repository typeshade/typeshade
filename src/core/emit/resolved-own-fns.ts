import type { Expr, ModuleDecl } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';

/** The module's own function names that a call in it actually RESOLVES to — a declared name
 *  reached by at least one `call` carrying a `declRef` to a declaration of that name.
 *
 *  Not every declared name: an intrinsic id a call of the module still means as the builtin
 *  must stay one. A module can hold a function `inverseSqrt` and a call of the builtin
 *  `inverseSqrt`: the declaration wins every call the author wrote, and a call the compiler wrote
 *  is the builtin (Rule 9.5). Keyed on the name alone, emit called the user's function for both:
 *  the GLSL went from `inversesqrt(p.x)` to `inverseSqrt(p.x)` while the CPU oracle still
 *  computed the intrinsic — one module, three answers. The WGSL and GLSL writers rename such a
 *  declaration before anything reads a name (`renamePredeclaredFunctions`), so on them the two
 *  are never one name; this guard is what a backend with no rename list falls back to.
 *
 *  Not `declRef` per call either. That field is documented as never read by the emit path and
 *  is freely dropped by pass rewrites, so a rewrite that dropped it on one call would flip that
 *  call's emit while its twin two lines up kept it. Taking the NAMES some call resolves to
 *  keeps the decision per module: a pass that drops `declRef` everywhere falls back to the
 *  intrinsic (which is what emit did before this existed), and one that drops it here and there
 *  cannot split a module's answer in two. */
export function resolvedOwnFns(lowered: ModuleDecl): ReadonlySet<string> {
  const declared = new Set(lowered.funcs.map((f) => f.name));
  if (declared.size === 0) return declared;
  const resolved = new Set<string>();
  for (const f of lowered.funcs) {
    for (const s of f.body) {
      eachStmtExpr(s, (e: Expr) => {
        eachExpr(e, (x: Expr) => {
          if (x.op === 'call' && x.declRef !== undefined && declared.has(x.fn)) resolved.add(x.fn);
        });
      });
    }
  }
  return resolved;
}
