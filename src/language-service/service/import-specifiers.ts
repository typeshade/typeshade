import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isExportDeclaration,
  isExternalModuleReference,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isStringLiteral,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';

const importSpecifiers = new WeakMap<SourceFile, readonly string[]>();

export function importSpecifiersOf(sourceFile: SourceFile): readonly string[] {
  const known = importSpecifiers.get(sourceFile);
  if (known !== undefined) return known;
  const out: string[] = [];
  const visit = (node: Node): void => {
    if (isImportDeclaration(node) || isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier;
      if (specifier !== undefined && isStringLiteral(specifier)) out.push(specifier.text);
    } else if (isImportTypeNode(node)) {
      const argument = node.argument;
      if (isLiteralTypeNode(argument) && isStringLiteral(argument.literal)) {
        out.push(argument.literal.text);
      }
    } else if (
      isCallExpression(node) &&
      node.expression.kind === SyntaxKind.ImportKeyword &&
      node.arguments[0] !== undefined &&
      isStringLiteralLikeNode(node.arguments[0])
    ) {
      out.push(node.arguments[0].text);
    } else if (isExternalModuleReference(node) && isStringLiteral(node.expression)) {
      out.push(node.expression.text);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  importSpecifiers.set(sourceFile, out);
  return out;
}
