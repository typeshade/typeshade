import type { Node } from 'typescript/ast';
import type { ConstDecl, Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { spanOf } from '../span.js';

const BRANCH = '__writtenBranch';
const CHAIN = '__continuesIf';
const SELECT = '__writtenSelect';

interface WrittenAt {
  readonly span: SourceSpan;
}

interface Marks {
  [BRANCH]?: WrittenAt;
  [CHAIN]?: true;
  [SELECT]?: true;
}

const branches = new WeakMap<Stmt | Expr, WrittenAt>();
const chained = new WeakSet<Stmt | Expr>();
const selects = new WeakSet<Stmt | Expr>();

const marks = (node: Stmt | Expr): Marks => node as Marks;

export function branchWrittenAs<N extends Stmt | Expr>(branch: N, node: Node): N {
  marks(branch)[BRANCH] = { span: spanOf(node.getSourceFile(), node) };
  return branch;
}

export function sameBranchAs<N extends Stmt | Expr>(from: Stmt | Expr, branch: N): N {
  const at = marks(from)[BRANCH];
  if (at !== undefined) marks(branch)[BRANCH] = at;
  return branch;
}

export function continuingItsIf<S extends Stmt>(elseIf: S): S {
  marks(elseIf)[CHAIN] = true;
  return elseIf;
}

export function writtenAsCall(select: Expr): void {
  marks(select)[SELECT] = true;
}

export const isWrittenSelect = (e: Expr): boolean => selects.has(e);
export const writtenBranchOf = (node: Stmt | Expr): SourceSpan | undefined =>
  branches.get(node)?.span;
export const continuesItsIf = (s: Stmt): boolean => chained.has(s);

type Bodies = Pick<ModuleDecl, 'funcs' | 'vars'> & { readonly consts: readonly ConstDecl[] };

function eachNode({ funcs, consts, vars }: Bodies, visit: (node: Stmt | Expr) => void): void {
  const statement = (s: Stmt): void => {
    visit(s);
    eachStmtExpr(s, (e) => eachExpr(e, visit), statement);
  };
  for (const f of funcs) f.body.forEach(statement);
  for (const c of consts) if (c.valueExpr !== undefined) eachExpr(c.valueExpr, visit);
  for (const v of vars ?? []) if (v.init !== undefined) eachExpr(v.init, visit);
}

export function settleWrittenForms(m: Bodies): void {
  const settled = new Set(m.funcs);
  const settle = (node: Stmt | Expr): void => {
    const { [BRANCH]: at, [CHAIN]: isChained, [SELECT]: isSelect } = marks(node);
    if (at !== undefined) branches.set(node, at);
    if (isChained) chained.add(node);
    if (isSelect) selects.add(node);
    delete marks(node)[BRANCH];
    delete marks(node)[CHAIN];
    delete marks(node)[SELECT];
    if ('op' in node && node.op === 'call' && node.declRef && !settled.has(node.declRef)) {
      settled.add(node.declRef);
      eachNode({ funcs: [node.declRef], consts: [] }, settle);
    }
  };
  eachNode(m, settle);
}

export function placesOfBranches(funcs: readonly FuncDecl[]): readonly WrittenAt[] {
  const out: WrittenAt[] = [];
  eachNode({ funcs, consts: [] }, (node) => {
    const at = branches.get(node);
    if (at !== undefined) out.push(at);
  });
  return out;
}
