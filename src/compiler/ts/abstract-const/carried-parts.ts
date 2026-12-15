import ts from 'typescript';
import { hasNoWrittenResult } from '../written-annotation.js';
import { skipParenNodes } from './written-syntax.js';

export function carriedParts(n: ts.Expression): readonly ts.Expression[] | undefined {
  if (ts.isConditionalExpression(n)) return [n.whenTrue, n.whenFalse];
  if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return undefined;
  const name = n.expression.text;
  if (name === 'select' && n.arguments.length === 3) return n.arguments.slice(0, 2);
  if (['abs', 'sign', 'min', 'max', 'clamp'].includes(name) && n.arguments.length > 0) {
    return n.arguments;
  }
  return undefined;
}

export function genericArgument(
  f: ts.FunctionDeclaration,
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ts.Expression | null | undefined {
  const result = hasNoWrittenResult(f, sourceFile) ? undefined : f.type!.getText(sourceFile);
  if (result === undefined || !(f.typeParameters ?? []).some((t) => t.name.text === result)) {
    return undefined;
  }
  const at = f.parameters.findIndex(
    (p) => p.type !== undefined && p.type.getText(sourceFile) === result,
  );
  const returns: ts.ReturnStatement[] = [...(f.body?.statements ?? [])].filter(
    ts.isReturnStatement,
  );
  const param = f.parameters[at];
  if (
    param === undefined ||
    !ts.isIdentifier(param.name) ||
    returns.length === 0 ||
    !returns.every(
      (r) =>
        r.expression !== undefined &&
        ts.isIdentifier(skipParenNodes(r.expression)) &&
        (skipParenNodes(r.expression) as ts.Identifier).text === (param.name as ts.Identifier).text,
    )
  ) {
    return null;
  }
  return call.arguments[at] ?? null;
}
