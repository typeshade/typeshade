import type { FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { sourceSpanOf, type SourceSpan } from '../ir/span.js';
import type { ShaderType } from '../ir/types.js';
import { eachStmtExpr } from '../ir/visit.js';
import { isMemoryName } from './caller-memory.js';
import { reachFrom } from './stage-bindings.js';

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
      returned.add(expr.op === 'varref' || expr.op === 'param' ? expr.name : '');
      if (returned.size > 1)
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
