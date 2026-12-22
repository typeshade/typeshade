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
  isElementAccessExpression,
  isForInStatement,
  isForOfStatement,
  isIdentifier,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isSpreadElement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { provenI32Minimum, type Reading } from './reading.js';
import { calleeAt } from './callee-at.js';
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

const writtenByPattern = (id: Node): boolean => {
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

const provesScalarMinimum = (n: Expression, reads: MinimumReads): boolean =>
  (isIdentifier(n) ||
    (isCallExpression(n) && isIdentifier(n.expression) && n.expression.text === 'i32')) &&
  bitsOf(n, reads, 0, false) === MINIMUM;

const I32_VECTOR_TYPE = /^vec[234](<i32>|i)$/;

const i32VectorConstructor = (n: Node, reads: MinimumReads): n is CallExpression =>
  isCallExpression(n) &&
  isIdentifier(n.expression) &&
  reads.declarationOf(n.expression.text, n) === undefined &&
  calleeAt(n.expression.text, n) === undefined &&
  I32_VECTOR_TYPE.test(
    n.expression.text +
      (n.typeArguments === undefined
        ? ''
        : `<${n.typeArguments.map((t) => t.getText()).join(',')}>`),
  );

const accessChainTop = (id: Identifier): Node => {
  let n: Node = id;
  for (let p = n.parent; ; n = p, p = n.parent) {
    const reaches =
      isParenthesizedExpression(p) ||
      ((isPropertyAccessExpression(p) || isElementAccessExpression(p)) && p.expression === n);
    if (!reaches) return n;
  }
};

const storesInto = (id: Identifier): boolean => {
  const top = accessChainTop(id);
  const p = top.parent;
  if (top !== id && (isTarget(top, p) || writtenByPattern(top))) return true;
  if (
    (isPrefixUnaryExpression(p) || isPostfixUnaryExpression(p)) &&
    (p.operator === SyntaxKind.PlusPlusToken || p.operator === SyntaxKind.MinusMinusToken)
  ) {
    return true;
  }
  return (
    isBinaryExpression(p) &&
    p.left === top &&
    p.operatorToken.kind >= SyntaxKind.FirstCompoundAssignment &&
    p.operatorToken.kind <= SyntaxKind.LastCompoundAssignment
  );
};

function vectorInitializerOf(id: Identifier, reads: MinimumReads): Expression | undefined {
  const d = reads.declarationOf(id.text, id);
  if (
    d === undefined ||
    !isVariableDeclaration(d) ||
    !isIdentifier(d.name) ||
    reads.reassignedAnywhere(d) ||
    patternAssigned(d, reads)
  ) {
    return undefined;
  }
  const written = reads.writtenTypeText(d, id.getSourceFile());
  if (written !== undefined && !I32_VECTOR_TYPE.test(written.replace(/\s/g, ''))) return undefined;
  return referencesOf(d, reads).some(storesInto) ? undefined : d.initializer;
}

const statesI32 = (n: Expression, reads: MinimumReads): boolean => {
  if (!isIdentifier(n)) return false;
  const d = reads.declarationOf(n.text, n);
  return (
    d !== undefined &&
    isVariableDeclaration(d) &&
    reads.writtenTypeText(d, n.getSourceFile()) === 'i32'
  );
};

const componentProvesMinimum = (a: Expression, reads: MinimumReads): boolean => {
  const n = skipParenNodes(a);
  return bitsOf(n, reads, 0, !statesI32(n, reads)) === MINIMUM;
};

function provesVectorMinimum(e: Expression, reads: MinimumReads, depth: number): boolean {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return false;
  if (isIdentifier(n)) {
    const init = vectorInitializerOf(n, reads);
    return init !== undefined && provesVectorMinimum(init, reads, depth + 1);
  }
  return (
    i32VectorConstructor(n, reads) &&
    n.arguments.some(
      (a) => componentProvesMinimum(a, reads) || provesVectorMinimum(a, reads, depth + 1),
    )
  );
}

export const provesI32Minimum = (arg: Expression, reads: MinimumReads): boolean => {
  const n = skipParenNodes(arg);
  return provesScalarMinimum(n, reads) || provesVectorMinimum(n, reads, 0);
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
