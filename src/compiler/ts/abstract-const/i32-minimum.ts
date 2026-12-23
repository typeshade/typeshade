import ts from 'typescript';
import { provenI32Minimum, type Reading } from './reading.js';
import { calleeAt } from './callee-at.js';
import { identifiersNamed } from './syntax-lookup.js';
import { skipParenNodes } from './written-syntax.js';

export interface MinimumReads {
  readonly readingsFrom: (e: ts.Expression) => readonly Reading[];
  readonly constNumber: (e: ts.Expression) => number | undefined;
  readonly declarationOf: (name: string, at: ts.Node) => ts.Node | undefined;
  readonly writtenTypeText: (d: ts.VariableDeclaration, sf: ts.SourceFile) => string | undefined;
  readonly reassignedAnywhere: (d: ts.VariableDeclaration) => boolean;
}

const isTarget = (n: ts.Node, p: ts.Node): boolean =>
  (ts.isBinaryExpression(p) &&
    p.left === n &&
    p.operatorToken.kind === ts.SyntaxKind.EqualsToken) ||
  ((ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === n);

export const writtenByPattern = (id: ts.Node): boolean => {
  let n: ts.Node = id;
  for (let p = n.parent; p !== undefined; n = p, p = n.parent) {
    if (n !== id && isTarget(n, p)) return true;
    const passes =
      ts.isParenthesizedExpression(p) ||
      ts.isSpreadElement(p) ||
      ts.isArrayLiteralExpression(p) ||
      ts.isObjectLiteralExpression(p) ||
      ts.isShorthandPropertyAssignment(p) ||
      (ts.isPropertyAssignment(p) && p.initializer === n);
    if (!passes) return n !== id && isTarget(n, p);
  }
  return false;
};

const patternAssigned = (d: ts.VariableDeclaration, reads: MinimumReads): boolean =>
  ts.isIdentifier(d.name) &&
  identifiersNamed(d.getSourceFile(), d.name.text).some(
    (id) => id !== d.name && writtenByPattern(id) && reads.declarationOf(id.text, id) === d,
  );

function initializerOf(id: ts.Identifier, reads: MinimumReads): ts.Expression | undefined {
  const d = reads.declarationOf(id.text, id);
  return d !== undefined &&
    ts.isVariableDeclaration(d) &&
    ts.isIdentifier(d.name) &&
    [undefined, 'i32'].includes(reads.writtenTypeText(d, id.getSourceFile())) &&
    !reads.reassignedAnywhere(d) &&
    !patternAssigned(d, reads)
    ? d.initializer
    : undefined;
}

const MINIMUM = -2147483648;
const DEPTH = 16;

function bitsOf(
  e: ts.Expression,
  reads: MinimumReads,
  depth: number,
  converted: boolean,
): number | undefined {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return undefined;
  if (ts.isIdentifier(n)) {
    const init = initializerOf(n, reads);
    return init === undefined ? undefined : bitsOf(init, reads, depth + 1, converted);
  }
  if (
    ts.isCallExpression(n) &&
    ts.isIdentifier(n.expression) &&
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

const provesScalarMinimum = (n: ts.Expression, reads: MinimumReads): boolean =>
  (ts.isIdentifier(n) ||
    (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'i32')) &&
  bitsOf(n, reads, 0, false) === MINIMUM;

const I32_VECTOR_TYPE = /^vec[234](<i32>|i)$/;

const i32VectorConstructor = (n: ts.Node, reads: MinimumReads): n is ts.CallExpression =>
  ts.isCallExpression(n) &&
  ts.isIdentifier(n.expression) &&
  reads.declarationOf(n.expression.text, n) === undefined &&
  calleeAt(n.expression.text, n) === undefined &&
  I32_VECTOR_TYPE.test(
    n.expression.text +
      (n.typeArguments === undefined
        ? ''
        : `<${n.typeArguments.map((t) => t.getText()).join(',')}>`),
  );

const accessChainTop = (id: ts.Identifier): ts.Node => {
  let n: ts.Node = id;
  for (let p = n.parent; ; n = p, p = n.parent) {
    const reaches =
      ts.isParenthesizedExpression(p) ||
      ((ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) && p.expression === n);
    if (!reaches) return n;
  }
};

const storesInto = (id: ts.Identifier): boolean => {
  const top = accessChainTop(id);
  const p = top.parent;
  if (top !== id && (isTarget(top, p) || writtenByPattern(top))) return true;
  if (
    (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) &&
    (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)
  ) {
    return true;
  }
  return (
    ts.isBinaryExpression(p) &&
    p.left === top &&
    p.operatorToken.kind >= ts.SyntaxKind.FirstCompoundAssignment &&
    p.operatorToken.kind <= ts.SyntaxKind.LastCompoundAssignment
  );
};

function vectorInitializerOf(id: ts.Identifier, reads: MinimumReads): ts.Expression | undefined {
  const d = reads.declarationOf(id.text, id);
  if (
    d === undefined ||
    !ts.isVariableDeclaration(d) ||
    !ts.isIdentifier(d.name) ||
    reads.reassignedAnywhere(d) ||
    patternAssigned(d, reads)
  ) {
    return undefined;
  }
  const written = reads.writtenTypeText(d, id.getSourceFile());
  if (written !== undefined && !I32_VECTOR_TYPE.test(written.replace(/\s/g, ''))) return undefined;
  return referencesOf(d, reads).some(storesInto) ? undefined : d.initializer;
}

const statesI32 = (n: ts.Expression, reads: MinimumReads): boolean => {
  if (!ts.isIdentifier(n)) return false;
  const d = reads.declarationOf(n.text, n);
  return (
    d !== undefined &&
    ts.isVariableDeclaration(d) &&
    reads.writtenTypeText(d, n.getSourceFile()) === 'i32'
  );
};

const componentProvesMinimum = (a: ts.Expression, reads: MinimumReads): boolean => {
  const n = skipParenNodes(a);
  return bitsOf(n, reads, 0, !statesI32(n, reads)) === MINIMUM;
};

function provesVectorMinimum(e: ts.Expression, reads: MinimumReads, depth: number): boolean {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return false;
  if (ts.isIdentifier(n)) {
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

export const provesI32Minimum = (arg: ts.Expression, reads: MinimumReads): boolean => {
  const n = skipParenNodes(arg);
  return provesScalarMinimum(n, reads) || provesVectorMinimum(n, reads, 0);
};

const referencesOf = (d: ts.VariableDeclaration, reads: MinimumReads): readonly ts.Identifier[] =>
  ts.isIdentifier(d.name)
    ? identifiersNamed(d.getSourceFile(), d.name.text).filter(
        (id) => id !== d.name && reads.declarationOf(id.text, id) === d,
      )
    : [];

const outer = (n: ts.Node): ts.Node | undefined => {
  let up = n.parent;
  while (up !== undefined && ts.isParenthesizedExpression(up)) up = up.parent;
  return up;
};

const isCall = (n: ts.Node | undefined, name: string): n is ts.CallExpression =>
  n !== undefined &&
  ts.isCallExpression(n) &&
  ts.isIdentifier(n.expression) &&
  n.expression.text === name;

export const reachesAbsOfI32 = (
  n: ts.Node,
  reads: MinimumReads,
  converted = false,
  depth = 0,
): boolean => {
  const up = outer(n);
  if (up === undefined || depth > DEPTH) return false;
  if (isCall(up, 'i32')) return reachesAbsOfI32(up, reads, true, depth + 1);
  if (isCall(up, 'abs')) return converted;
  if (
    ts.isVariableDeclaration(up) &&
    ts.isIdentifier(up.name) &&
    !reads.reassignedAnywhere(up) &&
    !patternAssigned(up, reads)
  ) {
    return referencesOf(up, reads).some((id) => reachesAbsOfI32(id, reads, converted, depth + 1));
  }
  return false;
};
