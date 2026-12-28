import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { FnWrites } from '../../../core/passes/effects.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { shownCallee } from './state.js';

export function writingFunctions(
  callee: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
  writes: FnWrites,
  sourceFile: SourceFile,
): readonly string[] {
  if (shownCallee(sourceFile, callee.name) === callee.name) return [callee.name];
  const found = new Set<string>();
  const scan = (s: FuncDecl['body'][number]): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          const member = x.op === 'call' ? funcs.get(x.fn) : undefined;
          const written = member && writes.get(member.name);
          if (member?.params.some((p) => p.mode === 'inout' && written?.has(p.name)))
            found.add(member.name);
        }),
      scan,
    );
  callee.body.forEach(scan);
  return found.size > 0 ? [...found] : [callee.name];
}
