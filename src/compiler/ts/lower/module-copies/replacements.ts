import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../../core/ir/visit.js';
import { isObjectOrList } from '../../object-type.js';
import { addPlaces, chainOf, type Place } from './place.js';

function mayLeave(s: Stmt): boolean {
  if (s.s === 'return' || s.s === 'discard') return true;
  let leaves = false;
  eachStmtExpr(
    s,
    () => {},
    (inner) => {
      if (mayLeave(inner)) leaves = true;
    },
  );
  return leaves;
}

export class Replacements {
  private readonly made = new Map<string, Map<string, Place>>();
  private readonly somewhere = new Set<string | number>();

  constructor(
    funcs: readonly FuncDecl[],
    private readonly variables: ReadonlySet<string>,
  ) {
    for (const f of funcs) this.made.set(f.name, new Map());
    for (const f of funcs) this.noteEvery(f);
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of funcs) {
        for (const s of f.body as readonly Stmt[]) {
          if (addPlaces(this.made.get(f.name)!, this.madeBy(s))) grew = true;
          if (mayLeave(s)) break;
        }
      }
    }
  }

  madeBy(s: Stmt): Place[] {
    if (s.s === 'call') return this.madeByCall(s.expr);
    if (s.s === 'let') return this.madeByCall(s.expr);
    return s.s === 'assign' ? this.placeOf(s.target) : [];
  }

  madeByCall(e: Expr): Place[] {
    return e.op === 'call' ? [...(this.made.get(e.fn)?.values() ?? [])] : [];
  }

  isReplaced(root: string | number): boolean {
    return this.somewhere.has(root);
  }

  private placeOf(target: Expr): Place[] {
    const { root, steps } = chainOf(target);
    return root.op === 'varref' && isObjectOrList(target.type) && this.variables.has(root.name)
      ? [{ root: root.name, steps }]
      : [];
  }

  private noteEvery(f: FuncDecl): void {
    const visit = (s: Stmt): void => {
      if (s.s === 'assign') {
        for (const { root } of this.placeOf(s.target)) this.somewhere.add(root);
      }
      eachStmtExpr(s, () => {}, visit);
    };
    for (const s of f.body as readonly Stmt[]) visit(s);
  }
}
