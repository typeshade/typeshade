import type { Stmt } from '../../../ir/index.js';
import { fnWrites } from '../../effects.js';
import { collectMutatedRoots } from '../../opt/expr-utils.js';
import { mapStmts, type LintRule } from '../engine.js';

/** Collect the names declared by a 'var' Stmt, recursing into nested blocks. */
function collectVars(body: readonly Stmt[], out: { name: string }[]): void {
  for (const s of body) {
    if (s.s === 'var') out.push({ name: s.name });
    if (s.s === 'if') {
      for (const arm of s.arms) collectVars(arm.body, out);
      if (s.elseBody) collectVars(s.elseBody, out);
    } else if (s.s === 'for') {
      collectVars([s.init, s.update], out);
      collectVars(s.body, out);
    } else if (s.s === 'switch') {
      for (const c of s.cases) collectVars(c.body, out);
      if (s.defaultBody) collectVars(s.defaultBody, out);
    }
  }
}

/** A `var` that is never reassigned should be a `let` (immutable). Flags any 'var'
 *  Stmt whose name no statement of the fn body assigns and no call takes by reference. */
export const preferLetOverVar: LintRule = {
  id: 'prefer-let-over-var',
  description: 'a var that is never reassigned should be a let',
  severity: 'warning',
  category: 'style',
  create: (ctx) => ({
    Func(f) {
      const reassigned = new Set<string>();
      collectMutatedRoots(f.body, reassigned, fnWrites(ctx.module));
      const vars: { name: string }[] = [];
      collectVars(f.body, vars);
      for (const v of vars) {
        if (!reassigned.has(v.name)) {
          ctx.report(`var '${v.name}' in fn '${f.name}' is never reassigned — use let`, {
            fn: f.name,
          });
        }
      }
    },
  }),
  // auto-fix: rewrite each never-reassigned `var name = init` to `let name = init`.
  fix(m) {
    let changed = false;
    const writes = fnWrites(m);
    const funcs = m.funcs.map((f) => {
      const reassigned = new Set<string>();
      collectMutatedRoots(f.body, reassigned, writes);
      const body = mapStmts(f.body, (s) => {
        if (s.s === 'var' && s.init !== undefined && !reassigned.has(s.name)) {
          changed = true;
          return { s: 'let', name: s.name, expr: s.init };
        }
        return s;
      });
      return { ...f, body };
    });
    return changed ? { ...m, funcs } : null;
  },
};
