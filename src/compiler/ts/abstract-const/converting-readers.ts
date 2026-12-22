import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { reassignedAnywhere } from './reassigned-anywhere.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';
import { scalarOfTypeText, writtenTypeText } from './written-syntax.js';

const BIT_READERS = new Set([
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.CaretToken,
]);

const SHIFT_READERS = new Set([
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
]);

export function readAsI32Bits(division: ts.Node): boolean {
  const use = skipParenUp(division);
  const p = use.parent;
  if (ts.isPrefixUnaryExpression(p)) return p.operator === ts.SyntaxKind.TildeToken;
  if (!ts.isBinaryExpression(p)) return false;
  const kind = p.operatorToken.kind;
  return BIT_READERS.has(kind) || (SHIFT_READERS.has(kind) && p.left === use);
}

export function writtenConversionReads(division: ts.Node): boolean {
  const use = skipParenUp(division);
  const p = use.parent;
  return (
    ts.isCallExpression(p) &&
    ts.isIdentifier(p.expression) &&
    (p.expression.text === 'i32' || p.expression.text === 'u32') &&
    p.arguments.length === 1 &&
    p.arguments[0] === use
  );
}

const integerText = (type: ts.TypeNode | undefined): boolean => {
  const scalar = type === undefined ? undefined : scalarOfTypeText(type.getText());
  return scalar === 'i32' || scalar === 'u32';
};

export function declaredIntegerReads(division: ts.Node): boolean {
  const use = skipParenUp(division);
  const p = use.parent;
  if (ts.isVariableDeclaration(p)) return p.initializer === use && integerText(p.type);
  if (!ts.isReturnStatement(p)) return false;
  const fn = ts.findAncestor(p, ts.isFunctionLike);
  return fn !== undefined && integerText(fn.type);
}

export function onlyConverted(division: ts.Node, type: 'i32' | 'u32', depth = 0): boolean {
  if (writtenConversionReads(division) || declaredIntegerReads(division)) return true;
  if (type === 'i32' && readAsI32Bits(division)) return true;
  const p = skipParenUp(division).parent;
  if (depth > 16 || !ts.isVariableDeclaration(p) || !ts.isIdentifier(p.name)) return false;
  if (writtenTypeText(p, p.getSourceFile()) !== undefined || reassignedAnywhere(p)) return false;
  const name = p.name.text;
  const reads = identifiersNamed(p.getSourceFile(), name).filter(
    (id) => id !== p.name && declarationOf(name, id) === p,
  );
  return reads.length > 0 && reads.every((id) => onlyConverted(id, type, depth + 1));
}
