import { asOneUnit } from '../../sequence/moved.js';
import { withSpan } from '../../span.js';
import ts from 'typescript';
import type { Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { lowerChainPrelude } from '../chains.js';
import { localFunctionOf } from '../local-functions/model.js';
import { lowerDeclarationKind } from './declaration-kind.js';

export function lowerVariableStatement(
  node: ts.VariableStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  return lowerDeclarationList(node.declarationList, node, sourceFile, scope, diagnostics);
}

export function lowerDeclarationList(
  list: ts.VariableDeclarationList,
  statement: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  declarations: readonly ts.VariableDeclaration[] = list.declarations,
): Stmt | Stmt[] | undefined {
  const isConst = (list.flags & ts.NodeFlags.Const) !== 0;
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
  decl: ts.VariableDeclaration,
  isConst: boolean,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: ts.Node = decl,
): Stmt | Stmt[] | undefined {
  if (localFunctionOf(decl) !== undefined) return undefined;
  if (decl.initializer !== undefined) {
    const prelude = lowerChainPrelude(decl.initializer, sourceFile, scope, diagnostics);
    if (prelude === undefined) return undefined;
    if (prelude !== 'not-a-chain') {
      const rest = lowerDeclarationKind(decl, isConst, sourceFile, scope, diagnostics, spanNode);
      if (rest === undefined) return undefined;
      return [...prelude, ...(Array.isArray(rest) ? rest : [rest])];
    }
  }
  return lowerDeclarationKind(decl, isConst, sourceFile, scope, diagnostics, spanNode);
}
