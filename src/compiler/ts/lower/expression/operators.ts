import { ts } from '../../api/index.js';
import type { BinOp, CmpOp, LogOp } from '../../../../core/ir/nodes.js';

export function arithOperator(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.PlusToken:
      return '+';
    case ts.SyntaxKind.MinusToken:
      return '-';
    case ts.SyntaxKind.AsteriskToken:
      return '*';
    case ts.SyntaxKind.SlashToken:
      return '/';
    case ts.SyntaxKind.PercentToken:
      return '%';
    default:
      return undefined;
  }
}

export function bitwiseOperator(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.AmpersandToken:
      return '&';
    case ts.SyntaxKind.BarToken:
      return '|';
    case ts.SyntaxKind.CaretToken:
      return '^';
    case ts.SyntaxKind.LessThanLessThanToken:
      return '<<';
    case ts.SyntaxKind.GreaterThanGreaterThanToken:
      return '>>';
    default:
      return undefined;
  }
}

export function logicalOperator(kind: ts.SyntaxKind): LogOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.AmpersandAmpersandToken:
      return '&&';
    case ts.SyntaxKind.BarBarToken:
      return '||';
    default:
      return undefined;
  }
}

export function compareOperator(kind: ts.SyntaxKind): CmpOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.LessThanToken:
      return '<';
    case ts.SyntaxKind.GreaterThanToken:
      return '>';
    case ts.SyntaxKind.LessThanEqualsToken:
      return '<=';
    case ts.SyntaxKind.GreaterThanEqualsToken:
      return '>=';
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
      return '==';
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return '!=';
    case ts.SyntaxKind.EqualsEqualsToken:
      return '==';
    case ts.SyntaxKind.ExclamationEqualsToken:
      return '!=';
    default:
      return undefined;
  }
}

export function runtimeTypeTestSentence(kind: ts.SyntaxKind): string | undefined {
  switch (kind) {
    case ts.SyntaxKind.InstanceOfKeyword:
      return (
        '"instanceof" asks what a value is at run time. A struct on the GPU is its fields and ' +
        'nothing else — no type tag to read — and every call this file emits is resolved at ' +
        'compile time, so a base-typed value is its base. Give the struct a field saying which ' +
        'kind it holds, and branch on that.'
      );
    case ts.SyntaxKind.InKeyword:
      return (
        '"in" asks which fields a value has at run time. A struct on the GPU has exactly the ' +
        'fields its type declares, known at compile time, so the answer is already in the type: ' +
        'write the field access.'
      );
    default:
      return undefined;
  }
}

export function isValueSensitive(kind: ts.SyntaxKind): boolean {
  switch (kind) {
    case ts.SyntaxKind.SlashToken:
    case ts.SyntaxKind.PercentToken:
    case ts.SyntaxKind.LessThanToken:
    case ts.SyntaxKind.GreaterThanToken:
    case ts.SyntaxKind.LessThanEqualsToken:
    case ts.SyntaxKind.GreaterThanEqualsToken:
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return true;
    default:
      return false;
  }
}

export function isEqualityOperator(kind: ts.SyntaxKind): boolean {
  switch (kind) {
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsToken:
      return true;
    default:
      return false;
  }
}
