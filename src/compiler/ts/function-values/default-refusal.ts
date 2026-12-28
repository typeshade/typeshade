// Implements: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type {
  ArrowFunction,
  Expression,
  FunctionExpression,
  ParameterDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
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
import { functionValueSignature, type FunctionSignature } from './registry.js';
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

function ownErrors(
  node: ArrowFunction | FunctionExpression,
  signature: FunctionSignature,
  text: string,
  outer: FuncDecl['params'],
  scope: LoweringScope,
  sourceFile: SourceFile,
): TsCompilerDiagnostic[] {
  const said: TsCompilerDiagnostic[] = [];
  const written = argumentSignature(node, { ...signature, text }, sourceFile, said);
  if (written === undefined || isBlock(node.body)) return said;
  const body = node.body;
  const inner: TsCompilerDiagnostic[] = [];
  scope.withoutTrace(() => {
    scope.push();
    for (const p of written.params) {
      scope.define({ kind: 'param', name: p.name, irName: p.name, type: p.type, mutable: false });
    }
    scope.lower.expression(body, sourceFile, scope, inner);
    scope.pop();
  });
  const unknown = inner.filter(
    (d) =>
      (d.code === TS_CODES.UNKNOWN_FN || d.code === TS_CODES.UNKNOWN_NAME) &&
      !outer.some((p) => d.message.includes(`"${p.name}"`)),
  );
  return [...said, ...unknown];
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
    const own = ownErrors(x, signature, text, stub.params, scope, sourceFile);
    if (own.length > 0) return own;
  }
  const message =
    `The default for "${param.name}" is a function written there, or a generic one, which is ` +
    `not supported yet: name a function of the file that is not generic, or declare ` +
    `"${param.name}: ${optionalText(node)} = undefined" and take the value in the body with "??".`;
  return [makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED)];
}
