import type { Node } from 'typescript/ast';
import { LoweringScope } from '../context.js';
import type { DeclaredSymbolSink } from '../symbols.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { LoweringDispatch } from '../lowering-dispatch.js';
import { lowerExpression } from './expression.js';
import { lowerStatement, lowerStatements } from './statement.js';
import { lowerDeclarationList } from './statement/declaration.js';
import { lowerExpressionAsStatement } from './statement/expression-statement.js';
import { lowerLValue } from './statement/lvalue.js';

export const lowerDispatch: LoweringDispatch = {
  expression: lowerExpression,
  lvalue: lowerLValue,
  statement: lowerStatement,
  statements: lowerStatements,
  declarationList: lowerDeclarationList,
  expressionAsStatement: lowerExpressionAsStatement,
};

export function createLoweringScope(
  callees?: Map<string, FuncDecl>,
  symbols?: DeclaredSymbolSink,
  moduleKind?: 'constant' | 'variable',
  site?: Node,
): LoweringScope {
  const scope = new LoweringScope(callees, symbols, lowerDispatch);
  if (moduleKind !== undefined) scope.markModuleScope(moduleKind);
  scope.setSite(site);
  return scope;
}
