import type { Node, ParameterDeclaration, SignatureDeclaration, SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isModuleBlock,
  isSourceFile,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { patternText } from '../lower/function-signature/pattern-parameter.js';
import { pushDiag } from '../lower/push-diag.js';

function implemented(node: Node): boolean {
  const { parent } = node;
  if (isFunctionDeclaration(node))
    return (
      (isSourceFile(parent) || isModuleBlock(parent)) &&
      parent.statements.some(
        (s) => isFunctionDeclaration(s) && s.body !== undefined && s.name?.text === node.name?.text,
      )
    );
  if (!isClassLikeDeclaration(parent)) return false;
  if (isConstructorDeclaration(node))
    return parent.members.some((m) => isConstructorDeclaration(m) && m.body !== undefined);
  return (
    isMethodDeclaration(node) &&
    parent.members.some(
      (m) =>
        isMethodDeclaration(m) && m.body !== undefined && m.name.getText() === node.name.getText(),
    )
  );
}

const isOverloadSignature = (node: Node): node is SignatureDeclaration & Node =>
  (isFunctionDeclaration(node) || isMethodDeclaration(node) || isConstructorDeclaration(node)) &&
  node.body === undefined &&
  !node.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) &&
  implemented(node);

function sentence(p: ParameterDeclaration, sourceFile: SourceFile) {
  if (isIdentifier(p.name)) return undefined;
  const shown = `"${patternText(p.name, sourceFile)}"`;
  if (p.type === undefined)
    return {
      text: `Parameter ${shown} requires a TypeShade type annotation.`,
      code: TS_CODES.UNKNOWN_TYPE,
    };
  if (p.questionToken === undefined) return undefined;
  return {
    text:
      `An overload signature has a destructured parameter that is optional, ${shown}, which is ` +
      `not supported yet: remove the "?", as in "${patternText(p.name, sourceFile)}: ` +
      `${p.type.getText(sourceFile)}".`,
    code: TS_CODES.FUNCTION_SHAPE,
  };
}

export function refuseOverloadPatterns(
  node: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (!isOverloadSignature(node)) return;
  for (const p of node.parameters) {
    const said = sentence(p, sourceFile);
    if (said !== undefined) pushDiag(diagnostics, sourceFile, p, said.text, said.code);
  }
}
