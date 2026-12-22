import ts from 'typescript';
import { calleeAt } from '../callee-at.js';
import { identifiersNamed } from '../syntax-lookup.js';

export interface Call {
  readonly fn: ts.SignatureDeclaration;
  readonly site: ts.CallExpression;
  readonly from: Call | undefined;
}

interface Given {
  readonly e?: ts.Expression | undefined;
  readonly call: Call | undefined;
}

export function givenTo(p: ts.ParameterDeclaration, call: Call | undefined): Given | undefined {
  let frame = call;
  while (frame !== undefined && frame.fn !== p.parent) frame = frame.from;
  if (frame === undefined) return undefined;
  const args = frame.site.arguments;
  if (p.dotDotDotToken !== undefined || args.some(ts.isSpreadElement)) return { call: frame.from };
  const e = args[frame.fn.parameters.indexOf(p)];
  return e === undefined ? { e: p.initializer, call } : { e, call: frame.from };
}

export function callsOf(fn: ts.SignatureDeclaration): readonly ts.CallExpression[] {
  const named = ts.isFunctionDeclaration(fn)
    ? fn.name
    : ts.isVariableDeclaration(fn.parent)
      ? fn.parent.name
      : undefined;
  if (named === undefined || !ts.isIdentifier(named)) return [];
  return identifiersNamed(fn.getSourceFile(), named.text).flatMap((id) => {
    const p = id.parent;
    return ts.isCallExpression(p) &&
      p.expression === id &&
      p.questionDotToken === undefined &&
      calleeAt(named.text, id, Infinity) === fn
      ? [p]
      : [];
  });
}
