import type { FuncDecl, ModuleDecl, Stmt } from '../../../../core/ir/nodes.js';
import { sourceSpanOf, type SourceSpan } from '../../../../core/ir/span.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { eachStmtExpr } from '../../../../core/ir/visit.js';
import { isMemoryName } from '../../../../core/passes/caller-memory.js';
import { reachFrom } from '../../../../core/passes/stage-bindings.js';

export interface ChosenHandle {
  readonly in: FuncDecl;
  readonly name: string | undefined;
  readonly type: ShaderType;
  readonly span: SourceSpan | undefined;
}

function chosenIn(f: FuncDecl): ChosenHandle | undefined {
  let found: ChosenHandle | undefined;
  const returned = new Set<string>();
  const visit = (s: Stmt): void => {
    if (s.s === 'assign' && s.target.op === 'varref' && isMemoryName(s.target.type))
      found ??= { in: f, name: s.target.name, type: s.target.type, span: sourceSpanOf(s) };
    if (s.s === 'return' && s.expr !== undefined && isMemoryName(s.expr.type)) {
      const { expr } = s;
      if (expr.op === 'varref' || expr.op === 'param') returned.add(expr.name);
      if (returned.size > 1 || expr.op === 'index')
        found ??= { in: f, name: undefined, type: expr.type, span: sourceSpanOf(s) };
    }
    eachStmtExpr(s, () => {}, visit);
  };
  f.body.forEach(visit);
  return found;
}

export function chosenHandlesFrom(
  m: Pick<ModuleDecl, 'funcs'>,
  roots: readonly FuncDecl[],
): ChosenHandle[] {
  const { fns } = reachFrom({ consts: [], structs: [], bindings: [], funcs: m.funcs }, roots);
  return m.funcs.filter((f) => fns.has(f.name)).flatMap((f) => chosenIn(f) ?? []);
}
