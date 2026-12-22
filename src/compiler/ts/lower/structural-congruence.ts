// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { fileTaint, readingsFrom, storesOf } from '../abstract-const.js';
import { calleeAt } from '../abstract-const/callee-at.js';
import {
  mappedValues,
  reduceCallback,
  returnsOfCallback,
} from '../abstract-const/callback-sources.js';
import { elementSources } from '../abstract-const/element-stores.js';
import { incongruentReading } from '../abstract-const/exact-product.js';
import { parameterSources } from '../abstract-const/parameter-sources.js';
import { congruentReading, type Reading } from '../abstract-const/reading.js';
import { truncated } from '../abstract-const/same-tree.js';
import { walkDeclarationOf } from '../abstract-const/walk-declaration.js';
import {
  COUNTING_BUILTINS,
  returnsOf,
  skipParenNodes,
  writtenTypeText,
} from '../abstract-const/written-syntax.js';

const K = ts.SyntaxKind;
const DEPTH = 200;

const KEEPS = new Set<ts.SyntaxKind>([
  K.PlusToken,
  K.MinusToken,
  K.AsteriskToken,
  K.LessThanLessThanToken,
  K.AmpersandToken,
  K.BarToken,
  K.CaretToken,
  K.AmpersandAmpersandToken,
  K.BarBarToken,
  K.QuestionQuestionToken,
]);

const PATTERN_BUILTINS = new Set([
  ...COUNTING_BUILTINS,
  'firstTrailingBit',
  'reverseBits',
  'insertBits',
  'pack4xU8',
  'pack4xI8',
  'dot4U8Packed',
  'dot4I8Packed',
]);

interface Walk {
  readonly open: Set<ts.Node>;
  depth: number;
}

const settled = (x: Reading): boolean => x.unproven !== true && x.congruent !== true;

const sameIntegers = (e: ts.Expression): boolean =>
  readingsFrom(e).every((x) => !x.tree || (settled(x) && (x.agreeing === true || x.u32 === x.ts)));

const all = (values: readonly ts.Expression[], w: Walk): boolean =>
  values.every((v) => preserves(v, w));

const equalArguments = (n: ts.CallExpression, w: Walk): boolean =>
  n.arguments.every((a) => sameIntegers(a) && preserves(a, w));

function elementsPreserve(array: ts.Expression, w: Walk): boolean {
  const sourceFile = array.getSourceFile();
  const declared = (id: ts.Identifier) => walkDeclarationOf(id.text, id);
  const element = elementSources(array, fileTaint(sourceFile).elementReads!, declared, (d) =>
    storesOf(d, sourceFile).map((s) => (s.kind === 'value' ? s.expr : undefined)),
  );
  return all(element?.values ?? mappedValues(array) ?? [], w);
}

function storePreserves(s: ReturnType<typeof storesOf>[number], w: Walk): boolean {
  if (s.kind === 'value') return preserves(s.expr, w);
  if (s.kind === 'opaque') return true;
  if (s.op === K.GreaterThanGreaterThanToken) return sameIntegers(s.id) && preserves(s.expr, w);
  return KEEPS.has(s.op) && preserves(s.id, w) && preserves(s.expr, w);
}

function declarationPreserves(n: ts.Identifier, w: Walk): boolean {
  const d = walkDeclarationOf(n.text, n);
  if (d === undefined || ts.isBindingElement(d) || !ts.isIdentifier(d.name)) return true;
  if (writtenTypeText(d, n.getSourceFile()) !== undefined || w.open.has(d)) return true;
  w.open.add(d);
  const sources = ts.isParameter(d) ? parameterSources(d, n.getSourceFile()) : [];
  const given =
    !Array.isArray(sources) ||
    sources.every((s) => ('elementsOf' in s ? elementsPreserve(s.elementsOf, w) : preserves(s, w)));
  const kept = given && storesOf(d, n.getSourceFile()).every((s) => storePreserves(s, w));
  w.open.delete(d);
  return kept;
}

function functionPreserves(f: ts.SignatureDeclaration, w: Walk): boolean {
  const body = (f as ts.FunctionDeclaration).body as ts.ConciseBody | undefined;
  if (body === undefined || f.type !== undefined || w.open.has(f)) return true;
  w.open.add(f);
  const kept = all(ts.isBlock(body) ? returnsOf(body) : [body], w);
  w.open.delete(f);
  return kept;
}

function builtinPreserves(name: string, n: ts.CallExpression, w: Walk): boolean {
  if (name === 'u32' || name === 'i32') return true;
  if (name === 'select') return all(n.arguments.slice(0, 2), w);
  return PATTERN_BUILTINS.has(name) ? all(n.arguments, w) : equalArguments(n, w);
}

function callPreserves(n: ts.CallExpression, w: Walk): boolean {
  const callee = n.expression;
  if (ts.isPropertyAccessExpression(callee) && callee.expression.getText() === 'Math') {
    return equalArguments(n, w);
  }
  const reducer = reduceCallback(n);
  if (reducer !== undefined) {
    return all([...n.arguments.slice(1), ...returnsOfCallback(reducer)], w);
  }
  if (!ts.isIdentifier(callee)) return true;
  const f = calleeAt(callee.text, callee);
  if (f !== undefined) return functionPreserves(f, w);
  return (
    walkDeclarationOf(callee.text, callee) !== undefined || builtinPreserves(callee.text, n, w)
  );
}

function structurePreserves(n: ts.Expression, w: Walk): boolean {
  if (
    ts.isAsExpression(n) ||
    ts.isNonNullExpression(n) ||
    ts.isSatisfiesExpression(n) ||
    ts.isTypeAssertionExpression(n)
  ) {
    return preserves(n.expression, w);
  }
  if (ts.isPrefixUnaryExpression(n)) {
    return n.operator !== K.ExclamationToken && preserves(n.operand, w);
  }
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (k === K.CommaToken || k === K.EqualsToken) return preserves(n.right, w);
    if (k === K.GreaterThanGreaterThanToken) {
      return sameIntegers(n.left) && preserves(n.right, w);
    }
    return KEEPS.has(k) && all([n.left, n.right], w);
  }
  if (ts.isConditionalExpression(n)) return all([n.whenTrue, n.whenFalse], w);
  if (ts.isIdentifier(n)) return declarationPreserves(n, w);
  if (ts.isElementAccessExpression(n)) return elementsPreserve(n.expression, w);
  return !ts.isCallExpression(n) || callPreserves(n, w);
}

function preserves(e: ts.Expression, w: Walk): boolean {
  const n = skipParenNodes(e);
  if (ts.isNumericLiteral(n)) return true;
  const readings = readingsFrom(n);
  if (readings.some((x) => settled(x) && incongruentReading(x))) return false;
  if (readings.every(settled)) return true;
  if (++w.depth > DEPTH) return false;
  const kept = structurePreserves(n, w);
  w.depth--;
  return kept;
}

export function congruentValue(value: ts.Expression): boolean {
  const readings = readingsFrom(value);
  if (readings.every(congruentReading)) return true;
  if (readings.some(incongruentReading)) return false;
  return preserves(value, { open: new Set(), depth: 0 });
}

const provenToTruncate = (x: Reading): boolean =>
  x.stepped === true || (x.unproven !== true && congruentReading(x));

export function agreesByTruncation(value: ts.Expression, type: string): boolean {
  const operand = type === 'i32' ? truncated(value) : undefined;
  return operand !== undefined && readingsFrom(operand).every(provenToTruncate);
}
