import type {
  CallExpression,
  Expression,
  FunctionDeclaration,
  Identifier,
  ReturnStatement,
  SourceFile,
} from 'typescript/ast';
import {
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isReturnStatement,
} from 'typescript/ast/is';
import { skipParenNodes, writtenResultText } from './written-syntax.js';

export function carriedParts(n: Expression): readonly Expression[] | undefined {
  if (isConditionalExpression(n)) return [n.whenTrue, n.whenFalse];
  if (!isCallExpression(n) || !isIdentifier(n.expression)) return undefined;
  const name = n.expression.text;
  if (name === 'select' && n.arguments.length === 3) return n.arguments.slice(0, 2);
  if (['abs', 'sign', 'min', 'max', 'clamp'].includes(name) && n.arguments.length > 0) {
    return n.arguments;
  }
  return undefined;
}

export function genericArgument(
  f: FunctionDeclaration,
  call: CallExpression,
  sourceFile: SourceFile,
): Expression | null | undefined {
  const result = writtenResultText(f, sourceFile);
  if (result === undefined || !(f.typeParameters ?? []).some((t) => t.name.text === result)) {
    return undefined;
  }
  const at = f.parameters.findIndex(
    (p) => p.type !== undefined && p.type.getText(sourceFile) === result,
  );
  const returns: ReturnStatement[] = [...(f.body?.statements ?? [])].filter(isReturnStatement);
  const param = f.parameters[at];
  if (
    param === undefined ||
    !isIdentifier(param.name) ||
    returns.length === 0 ||
    !returns.every(
      (r) =>
        r.expression !== undefined &&
        isIdentifier(skipParenNodes(r.expression)) &&
        (skipParenNodes(r.expression) as Identifier).text === (param.name as Identifier).text,
    )
  ) {
    return null;
  }
  return call.arguments[at] ?? null;
}
