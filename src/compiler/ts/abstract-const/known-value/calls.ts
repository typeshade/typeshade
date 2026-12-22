import type {
  CallExpression,
  Expression,
  ParameterDeclaration,
  SignatureDeclaration,
} from 'typescript/ast';
import {
  isCallExpression,
  isFunctionDeclaration,
  isIdentifier,
  isSpreadElement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { absentLiteral } from '../../optional.js';
import { calleeAt } from '../callee-at.js';
import { identifiersNamed } from '../syntax-lookup.js';

export interface Call {
  readonly fn: SignatureDeclaration;
  readonly site: CallExpression;
  readonly from: Call | undefined;
}

interface Given {
  readonly e?: Expression | undefined;
  readonly call: Call | undefined;
}

export function givenTo(p: ParameterDeclaration, call: Call | undefined): Given | undefined {
  let frame = call;
  while (frame !== undefined && frame.fn !== p.parent) frame = frame.from;
  if (frame === undefined) return undefined;
  const args = frame.site.arguments;
  if (p.dotDotDotToken !== undefined || args.some(isSpreadElement)) return { call: frame.from };
  const e = args[frame.fn.parameters.indexOf(p)];
  const omitted = e === undefined || (p.initializer !== undefined && absentLiteral(e) === 1);
  return omitted ? { e: p.initializer, call } : { e, call: frame.from };
}

export function callsOf(fn: SignatureDeclaration): readonly CallExpression[] {
  const named = isFunctionDeclaration(fn)
    ? fn.name
    : isVariableDeclaration(fn.parent)
      ? fn.parent.name
      : undefined;
  if (named === undefined || !isIdentifier(named)) return [];
  return identifiersNamed(fn.getSourceFile(), named.text).flatMap((id) => {
    const p = id.parent;
    return isCallExpression(p) &&
      p.expression === id &&
      p.questionDotToken === undefined &&
      calleeAt(named.text, id, Infinity) === fn
      ? [p]
      : [];
  });
}
