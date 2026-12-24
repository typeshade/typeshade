import { SyntaxKind } from 'typescript/ast';
import type { Node, ParameterDeclaration, SourceFile } from 'typescript/ast';
import {
  isExpressionWithTypeArguments,
  isIdentifier,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isTypeNode,
} from 'typescript/ast/is';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { boundNames } from '../../link/plain/local-names.js';
import { pushDiag } from '../push-diag.js';

export function refuseDefaultReadingAParameter(
  p: ParameterDeclaration,
  parameters: readonly ParameterDeclaration[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const names = new Set<string>();
  for (const other of parameters) for (const name of boundNames(other.name)) names.add(name);
  let found: { at: Node; what: string } | undefined;
  const walk = (node: Node): void => {
    if (found || (isTypeNode(node) && !isExpressionWithTypeArguments(node))) return;
    if (node.kind === SyntaxKind.ThisKeyword) {
      found = { at: node, what: 'this' };
      return;
    }
    if (isPropertyAccessExpression(node)) {
      walk(node.expression);
      return;
    }
    if (isPropertyAssignment(node)) {
      walk(node.initializer);
      return;
    }
    if (isIdentifier(node) && names.has(node.text)) {
      found = { at: node, what: node.text };
      return;
    }
    node.forEachChild(walk);
  };
  walk(p.initializer!);
  if (!found) return false;
  const own = found.what === 'this';
  pushDiag(
    diagnostics,
    sourceFile,
    found.at,
    `A default cannot read ${own ? '"this"' : `the parameter "${found.what}"`}: the default is ` +
      `filled in where the function is called, and ${own ? '"this"' : `"${found.what}"`} is an ` +
      `expression there, which would then run a second time. Give "${isIdentifier(p.name) ? p.name.text : 'the parameter'}" a ` +
      `default that stands on its own and compute from ${own ? '"this"' : `"${found.what}"`} in the body.`,
    TS_CODES.FUNCTION_SHAPE,
  );
  return true;
}
