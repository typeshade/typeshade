import type { Node } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import { directiveStatementOf } from '../../compiler/ts/directive-statement.js';
import { readAt } from './read-at.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const rootOf = (node: Node): Node =>
  isPropertyAccessExpression(node) || isElementAccessExpression(node)
    ? rootOf(node.expression)
    : node;

export function isPlainFileListType(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
): boolean {
  const code = ruleCodeOf(context, diagnostic);
  const checker = context.checker;
  if ((code !== 2345 && code !== 2322) || checker === undefined) return false;
  const read = readAt(context.sourceFile, diagnostic);
  const root = read === undefined ? undefined : rootOf(read);
  if (read === undefined || root === undefined || !isIdentifier(root)) return false;
  const local = checker.getSymbolAtLocation(root);
  if (local === undefined || (local.flags & SymbolFlags.Alias) === 0) return false;
  const declaration = checker.getAliasedSymbol(local).declarations[0]?.resolve();
  if (declaration === undefined) return false;
  const type = checker.getTypeAtLocation(read);
  return (
    directiveStatementOf(declaration.getSourceFile()) === undefined &&
    type?.getProperty('length') !== undefined &&
    type.getProperty('map') !== undefined
  );
}
