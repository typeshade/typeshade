import { NodeFlags } from 'typescript/ast';
import type {
  Node,
  SourceFile,
  VariableDeclaration,
  VariableDeclarationList,
  VariableStatement,
} from 'typescript/ast';
import { asOneUnit } from '../../sequence/moved.js';
import { withSpan } from '../../span.js';
import type { Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { noteNamedThroughChain } from '../../object-share/chain-names.js';
import { lowerChainPrelude } from '../chains.js';
import { checkGenericReach } from '../../function-constants/static-holders.js';
import { declaresFunction } from '../local-functions/declares-function.js';
import { checkEarlyReads } from '../local-functions/early-alias-reads.js';
import { lowerDeclarationKind } from './declaration-kind.js';

export function lowerVariableStatement(
  node: VariableStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  return lowerDeclarationList(node.declarationList, node, sourceFile, scope, diagnostics);
}

export function lowerDeclarationList(
  list: VariableDeclarationList,
  statement: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  declarations: readonly VariableDeclaration[] = list.declarations,
): Stmt | Stmt[] | undefined {
  const isConst = (list.flags & NodeFlags.Const) !== 0;
  const single = declarations.length === 1;
  const results: Stmt[] = [];
  for (const decl of declarations) {
    const mark = scope.hoistMark();
    const one = lowerVariableDeclaration(
      decl,
      isConst,
      sourceFile,
      scope,
      diagnostics,
      single ? statement : decl,
    );
    const lowered = one === undefined ? [] : Array.isArray(one) ? one : [one];
    const moved = single ? [] : scope.takeHoisted(mark);
    for (const s of moved) withSpan(s, sourceFile, statement);
    results.push(...asOneUnit(moved, lowered));
  }
  if (results.length === 0) return undefined;
  return results.length === 1 ? results[0] : results;
}

function lowerVariableDeclaration(
  decl: VariableDeclaration,
  isConst: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: Node = decl,
): Stmt | Stmt[] | undefined {
  if (declaresFunction(decl)) {
    checkEarlyReads(decl, sourceFile, diagnostics);
    checkGenericReach(decl.initializer, sourceFile, scope, diagnostics);
    return undefined;
  }
  if (decl.initializer !== undefined) {
    const prelude = lowerChainPrelude(decl.initializer, sourceFile, scope, diagnostics);
    if (prelude === undefined) return undefined;
    if (prelude !== 'not-a-chain') {
      noteNamedThroughChain(decl);
      const mark = scope.hoistMark();
      const rest = lowerDeclarationKind(decl, isConst, sourceFile, scope, diagnostics, spanNode);
      const named = rest === undefined ? [] : Array.isArray(rest) ? rest : [rest];
      return [...prelude, ...asOneUnit(scope.takeHoisted(mark), named)];
    }
  }
  return lowerDeclarationKind(decl, isConst, sourceFile, scope, diagnostics, spanNode);
}
