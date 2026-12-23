// Implements: Rule 9.5 (docs/language-design.md; traced in reqs/).
import type { CallExpression, Expression, Node, SourceFile, TypeNode } from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { namespaceMemberOf } from '../../file-function.js';
import { declarationOf } from '../closures.js';
import { functionTypeOf } from '../function-types.js';
import { writtenText } from '../../written-context.js';
import { pushDiag } from '../push-diag.js';

interface Signature {
  readonly typeParameters?: { readonly length: number } | undefined;
}

function overloadsOf(name: string, home: Node): Signature[] {
  const overloads: Signature[] = [];
  home.forEachChild((n) => {
    if (isFunctionDeclaration(n) && n.name?.text === name) overloads.push(n);
  });
  return overloads;
}

const signatureOfType = (type: TypeNode | undefined): Signature[] => {
  const written = functionTypeOf(type);
  return written === undefined ? [] : [written];
};

function signaturesOf(callee: Expression, depth = 0): readonly Signature[] {
  if (depth > 8) return [];
  if (isArrowFunction(callee) || isFunctionExpression(callee)) return [callee];
  const declared = isIdentifier(callee)
    ? declarationOf(callee)
    : isPropertyAccessExpression(callee)
      ? namespaceMemberOf(callee)
      : undefined;
  if (declared === undefined) return [];
  if (isFunctionExpression(declared)) return [declared];
  if (isFunctionDeclaration(declared)) return overloadsOf(declared.name!.text, declared.parent);
  if (isParameterDeclaration(declared)) return signatureOfType(declared.type);
  if (!isVariableDeclaration(declared)) return [];
  if (declared.type !== undefined) return signatureOfType(declared.type);
  return declared.initializer === undefined ? [] : signaturesOf(declared.initializer, depth + 1);
}

export function refuseUnaskedTypeArguments(
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const written = node.typeArguments?.length ?? 0;
  if (written === 0) return false;
  const signatures = signaturesOf(node.expression);
  if (signatures.length === 0 || signatures.some((s) => (s.typeParameters?.length ?? 0) > 0)) {
    return false;
  }
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${writtenText(node.expression)}" takes 0 type argument(s), got ${String(written)}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return true;
}
