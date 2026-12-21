import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  Identifier,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isForInStatement,
  isForOfStatement,
  isIdentifier,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isSpreadElement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { provenI32Minimum, type Reading } from './reading.js';
import { identifiersNamed } from './syntax-lookup.js';
import { skipParenNodes } from './written-syntax.js';

export interface MinimumReads {
  readonly readingsFrom: (e: Expression) => readonly Reading[];
  readonly constNumber: (e: Expression) => number | undefined;
  readonly declarationOf: (name: string, at: Node) => Node | undefined;
  readonly writtenTypeText: (d: VariableDeclaration, sf: SourceFile) => string | undefined;
  readonly reassignedAnywhere: (d: VariableDeclaration) => boolean;
}

const isTarget = (n: Node, p: Node): boolean =>
  (isBinaryExpression(p) && p.left === n && p.operatorToken.kind === SyntaxKind.EqualsToken) ||
  ((isForOfStatement(p) || isForInStatement(p)) && p.initializer === n);

const writtenByPattern = (id: Identifier): boolean => {
  let n: Node = id;
  for (let p = n.parent; p !== undefined; n = p, p = n.parent) {
    if (n !== id && isTarget(n, p)) return true;
    const passes =
      isParenthesizedExpression(p) ||
      isSpreadElement(p) ||
      isArrayLiteralExpression(p) ||
      isObjectLiteralExpression(p) ||
      isShorthandPropertyAssignment(p) ||
      (isPropertyAssignment(p) && p.initializer === n);
    if (!passes) return n !== id && isTarget(n, p);
  }
  return false;
};

const patternAssigned = (d: VariableDeclaration, reads: MinimumReads): boolean =>
  isIdentifier(d.name) &&
  identifiersNamed(d.getSourceFile(), d.name.text).some(
    (id) => id !== d.name && writtenByPattern(id) && reads.declarationOf(id.text, id) === d,
  );

function initializerOf(id: Identifier, reads: MinimumReads): Expression | undefined {
  const d = reads.declarationOf(id.text, id);
  return d !== undefined &&
    isVariableDeclaration(d) &&
    isIdentifier(d.name) &&
    [undefined, 'i32'].includes(reads.writtenTypeText(d, id.getSourceFile())) &&
    !reads.reassignedAnywhere(d) &&
    !patternAssigned(d, reads)
    ? d.initializer
    : undefined;
}

const MINIMUM = -2147483648;
const DEPTH = 16;

function bitsOf(
  e: Expression,
  reads: MinimumReads,
  depth: number,
  converted: boolean,
): number | undefined {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return undefined;
  if (isIdentifier(n)) {
    const init = initializerOf(n, reads);
    return init === undefined ? undefined : bitsOf(init, reads, depth + 1, converted);
  }
  if (
    isCallExpression(n) &&
    isIdentifier(n.expression) &&
    (n.expression.text === 'i32' || n.expression.text === 'u32') &&
    n.arguments.length === 1
  ) {
    return bitsOf(n.arguments[0]!, reads, depth + 1, true);
  }
  if (!converted) return undefined;
  const xs = reads.readingsFrom(n);
  if (xs.length > 0) {
    return xs.every(provenI32Minimum) ? MINIMUM : undefined;
  }
  const c = reads.constNumber(n);
  return c === MINIMUM ? MINIMUM : undefined;
}

export const provesI32Minimum = (arg: Expression, reads: MinimumReads): boolean => {
  const n = skipParenNodes(arg);
  const inner =
    isIdentifier(n) ||
    (isCallExpression(n) && isIdentifier(n.expression) && n.expression.text === 'i32')
      ? bitsOf(n, reads, 0, false)
      : undefined;
  return inner === MINIMUM;
};

const referencesOf = (d: VariableDeclaration, reads: MinimumReads): readonly Identifier[] =>
  isIdentifier(d.name)
    ? identifiersNamed(d.getSourceFile(), d.name.text).filter(
        (id) => id !== d.name && reads.declarationOf(id.text, id) === d,
      )
    : [];

const outer = (n: Node): Node | undefined => {
  let up = n.parent;
  while (up !== undefined && isParenthesizedExpression(up)) up = up.parent;
  return up;
};

const isCall = (n: Node | undefined, name: string): n is CallExpression =>
  n !== undefined &&
  isCallExpression(n) &&
  isIdentifier(n.expression) &&
  n.expression.text === name;

export const reachesAbsOfI32 = (
  n: Node,
  reads: MinimumReads,
  converted = false,
  depth = 0,
): boolean => {
  const up = outer(n);
  if (up === undefined || depth > DEPTH) return false;
  if (isCall(up, 'i32')) return reachesAbsOfI32(up, reads, true, depth + 1);
  if (isCall(up, 'abs')) return converted;
  if (
    isVariableDeclaration(up) &&
    isIdentifier(up.name) &&
    !reads.reassignedAnywhere(up) &&
    !patternAssigned(up, reads)
  ) {
    return referencesOf(up, reads).some((id) => reachesAbsOfI32(id, reads, converted, depth + 1));
  }
  return false;
};
