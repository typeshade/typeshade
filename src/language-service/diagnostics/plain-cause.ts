import type { Node, VariableDeclaration } from 'typescript/ast';
import {
  isConditionalExpression,
  isElementAccessExpression,
  isFunctionLikeDeclaration,
  isPropertyAccessExpression,
  isQualifiedName,
  isIdentifier,
  isImportDeclaration,
  isSourceFile,
  isStringLiteral,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { directiveStatementOf } from '../../compiler/ts/directive-statement.js';
import { identifiersIn } from '../../compiler/ts/link/identifiers.js';
import { isWrapper } from '../../compiler/ts/link/plain/wrappers.js';
import type { DiagnosticFilterContext } from './types.js';

const importOf = (node: Node): Node | undefined => {
  for (let at: Node | undefined = node; at !== undefined; at = at.parent) {
    if (isImportDeclaration(at)) return at;
  }
  return undefined;
};

export function functionOf(node: Node): Node | undefined {
  for (let at = node.parent; at !== undefined; at = at.parent) {
    if (isFunctionLikeDeclaration(at)) return at;
  }
  return undefined;
}

function declarationOf(context: DiagnosticFilterContext, node: Node): Node | undefined {
  const declared = context.checker?.getSymbolAtLocation(node)?.declarations[0]?.resolve();
  if (declared !== undefined) return declared;
  if (!isIdentifier(node)) return undefined;
  return context.sourceFile.statements
    .filter(isImportDeclaration)
    .flatMap((statement) => identifiersIn(statement))
    .find((id) => id.text === node.text);
}

function isPlainModule(context: DiagnosticFilterContext, specifier: Node): boolean {
  if (!isStringLiteral(specifier)) return false;
  const file = declarationOf(context, specifier);
  return file !== undefined && isSourceFile(file) && directiveStatementOf(file) === undefined;
}

const accessTarget = (node: Node): Node | undefined =>
  isWrapper(node) || isPropertyAccessExpression(node) || isElementAccessExpression(node)
    ? node.expression
    : undefined;

export function readsPlainValue(
  context: DiagnosticFilterContext,
  expression: Node,
  seen = new Set<Node>(),
): boolean {
  if (isConditionalExpression(expression)) {
    return [expression.whenTrue, expression.whenFalse].some((branch) =>
      readsPlainValue(context, branch, new Set(seen)),
    );
  }
  const target = accessTarget(expression);
  if (target !== undefined) return readsPlainValue(context, target, seen);
  if (isQualifiedName(expression)) return readsPlainValue(context, expression.left, seen);
  if (isVariableDeclaration(expression)) return isInferredRead(context, expression, seen);
  const declaration = isIdentifier(expression) ? declarationOf(context, expression) : undefined;
  if (declaration === undefined || seen.has(declaration)) return false;
  seen.add(declaration);
  const imported = importOf(declaration);
  if (imported !== undefined && isImportDeclaration(imported)) {
    return isPlainModule(context, imported.moduleSpecifier);
  }
  return isVariableDeclaration(declaration) && isInferredRead(context, declaration, seen);
}

function isInferredRead(
  context: DiagnosticFilterContext,
  declaration: VariableDeclaration,
  seen: Set<Node>,
): boolean {
  return (
    declaration.type === undefined &&
    declaration.initializer !== undefined &&
    readsPlainValue(context, declaration.initializer, seen)
  );
}
