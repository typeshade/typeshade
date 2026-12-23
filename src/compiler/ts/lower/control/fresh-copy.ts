import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { mapChildren, mapStmtExpr } from '../../../../core/ir/visit.js';
import { cloneIr, type LoweringScope } from '../../context.js';

export function freshCopies(list: readonly Stmt[], scope: LoweringScope): () => Stmt[] {
  let first = true;
  return () => {
    const names = new Map<string, string>();
    const declare = (name: string, type: ShaderType, mutable: boolean): string => {
      const prefix = name.replace(/_\d+$/, '');
      names.set(name, first ? name : scope.defineTemp(prefix, type, mutable));
      return names.get(name)!;
    };
    const read = (e: Expr): Expr =>
      e.op === 'varref' && names.has(e.name)
        ? { ...e, name: names.get(e.name)! }
        : mapChildren(e, read);
    const copy = (s: Stmt): Stmt => {
      if (s.s === 'let')
        return { ...s, expr: read(s.expr), name: declare(s.name, s.expr.type, false) };
      if (s.s === 'var') {
        const init = s.init && read(s.init);
        return { ...s, ...(init && { init }), name: declare(s.name, s.type, true) };
      }
      return mapStmtExpr(s, read, copy);
    };
    const out = list.map((s) => copy(cloneIr(s)));
    first = false;
    return out;
  };
}
