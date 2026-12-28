// Implements: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, ParameterDeclaration, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { emittedMemberAt } from '../file-function.js';
import { argumentSignature } from '../lower/function-args.js';
import { functionValueSignature } from './registry.js';
import { wantedFunctionType } from './wanted.js';

function bare(e: Expression): Expression {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
}

function namesGeneric(x: Expression, scope: LoweringScope): boolean {
  if (isIdentifier(x)) {
    return scope.resolve(x.text) === undefined && scope.isGenericFunction(x.text);
  }
  return isPropertyAccessExpression(x) && scope.isGenericDeclaration(emittedMemberAt(x));
}

function optionalText(node: Expression): string {
  const written = (node.parent as ParameterDeclaration).type!.getText();
  return /\bundefined\b/.test(written) ? written : `${written} | undefined`;
}

export function madeFunctionDefault(
  stub: FuncDecl,
  index: number,
  node: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): TsCompilerDiagnostic[] | undefined {
  const param = stub.params[index]!;
  const wanted = wantedFunctionType(param.type) as ShaderType;
  const signature = functionValueSignature(wanted);
  if (signature === undefined) return undefined;
  const x = bare(node);
  const written = isArrowFunction(x) || isFunctionExpression(x);
  if (!written && !namesGeneric(x, scope)) return undefined;
  const text = authorTypeText(wanted);
  if (written) {
    const said: TsCompilerDiagnostic[] = [];
    argumentSignature(x, { ...signature, text }, sourceFile, said);
    if (said.length > 0) return said;
  }
  const message =
    `The default for "${param.name}" is a function written there, or a generic one, which is ` +
    `not supported yet: name a function of the file that is not generic, or declare ` +
    `"${param.name}: ${optionalText(node)} = undefined" and take the value in the body with "??".`;
  return [makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED)];
}
