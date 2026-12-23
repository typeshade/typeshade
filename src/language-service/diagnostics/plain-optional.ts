import type { CallExpression, Node } from 'typescript/ast';
import {
  isCallExpression,
  isClassElement,
  isExpression,
  isFunctionLikeDeclaration,
  isStatement,
} from 'typescript/ast/is';
import { SignatureKind } from 'typescript/sync';
import type { Checker } from 'typescript/sync';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { readsPlainValue } from './plain-cause.js';
import { statedAt } from './plain-value-repeats.js';
import { ruleCodeOf } from './rule-code.js';
import { spanOfNode, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

const MISMATCHES: ReadonlySet<number> = new Set([2322, 2345, 2538]);
const NO_OVERLOAD = 2769;
const UNDEFINED_REFUSED = /^\s*Type 'undefined' (is not assignable to|cannot be used as)/;

function refusesUndefinedAlone(diagnostic: TypeshadeDiagnostic): boolean {
  return UNDEFINED_REFUSED.test(diagnostic.message.split('\n').at(-1)!);
}

function isPlainOptional(context: DiagnosticFilterContext, value: Node): boolean {
  const { checker } = context;
  const type = checker?.getTypeAtLocation(value);
  return (
    checker !== undefined &&
    type !== undefined &&
    checker.isTypeAssignableTo(checker.getUndefinedType(), type) &&
    readsPlainValue(context, value)
  );
}

function callAround(node: Node): CallExpression | undefined {
  for (let at: Node | undefined = node; at !== undefined; at = at.parent) {
    if (isCallExpression(at)) return at;
  }
  return undefined;
}

function acceptsWithoutUndefined(checker: Checker, call: CallExpression): boolean {
  const callee = checker.getTypeAtLocation(call.expression);
  if (callee === undefined) return false;
  const given = call.arguments.map((argument) => checker.getTypeAtLocation(argument));
  return checker.getSignaturesOfType(callee, SignatureKind.Call).some((signature) =>
    given.every((type, index) => {
      if (type === undefined || index >= signature.parameters.length) return false;
      const parameter = checker.getParameterType(signature, index);
      const accepted = checker.getBaseConstraintOfType(parameter) ?? parameter;
      return checker.isTypeAssignableTo(checker.getNonNullableType(type), accepted);
    }),
  );
}

function isOverloadRead(context: DiagnosticFilterContext, node: Node): boolean {
  const call = callAround(node);
  const { checker } = context;
  return (
    checker !== undefined &&
    call !== undefined &&
    call.arguments.some((argument) => isPlainOptional(context, argument)) &&
    acceptsWithoutUndefined(checker, call)
  );
}

function holdsPlainOptional(context: DiagnosticFilterContext, node: Node): boolean {
  if (isExpression(node) && isPlainOptional(context, node)) return true;
  return node.forEachChild((child) => holdsPlainOptional(context, child) || undefined) ?? false;
}

const endsSite = (node: Node): boolean =>
  isStatement(node) || isFunctionLikeDeclaration(node) || isClassElement(node);

function siteOf(context: DiagnosticFilterContext, start: Node): Node | undefined {
  for (let node: Node | undefined = start; node !== undefined; node = node.parent) {
    if (isFunctionLikeDeclaration(node)) return undefined;
    if (holdsPlainOptional(context, node)) return node;
    if (endsSite(node)) return undefined;
  }
  return undefined;
}

export function isPlainOptionalRead(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  errors: readonly TypeshadeDiagnostic[],
): boolean {
  const code = ruleCodeOf(context, diagnostic);
  const { sourceFile } = context;
  if (typeof code !== 'number' || (!MISMATCHES.has(code) && code !== NO_OVERLOAD)) return false;
  const covered = spanOfNode(statedAt(context, diagnostic), sourceFile);
  if (errors.some((e) => e.uri === diagnostic.uri && within(e.span, covered))) return false;
  const start = nodeAtPosition(sourceFile, diagnostic.span.start);
  if (code === NO_OVERLOAD) return isOverloadRead(context, start);
  return refusesUndefinedAlone(diagnostic) && siteOf(context, start) !== undefined;
}
