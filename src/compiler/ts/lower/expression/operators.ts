import { SyntaxKind } from 'typescript/ast';
import type { BinOp, CmpOp, LogOp } from '../../../../core/ir/nodes.js';

export function arithOperator(kind: SyntaxKind): BinOp | undefined {
  switch (kind) {
    case SyntaxKind.PlusToken:
      return '+';
    case SyntaxKind.MinusToken:
      return '-';
    case SyntaxKind.AsteriskToken:
      return '*';
    case SyntaxKind.SlashToken:
      return '/';
    case SyntaxKind.PercentToken:
      return '%';
    default:
      return undefined;
  }
}

export function bitwiseOperator(kind: SyntaxKind): BinOp | undefined {
  switch (kind) {
    case SyntaxKind.AmpersandToken:
      return '&';
    case SyntaxKind.BarToken:
      return '|';
    case SyntaxKind.CaretToken:
      return '^';
    case SyntaxKind.LessThanLessThanToken:
      return '<<';
    case SyntaxKind.GreaterThanGreaterThanToken:
      return '>>';
    default:
      return undefined;
  }
}

export function logicalOperator(kind: SyntaxKind): LogOp | undefined {
  switch (kind) {
    case SyntaxKind.AmpersandAmpersandToken:
      return '&&';
    case SyntaxKind.BarBarToken:
      return '||';
    default:
      return undefined;
  }
}

export function compareOperator(kind: SyntaxKind): CmpOp | undefined {
  switch (kind) {
    case SyntaxKind.LessThanToken:
      return '<';
    case SyntaxKind.GreaterThanToken:
      return '>';
    case SyntaxKind.LessThanEqualsToken:
      return '<=';
    case SyntaxKind.GreaterThanEqualsToken:
      return '>=';
    case SyntaxKind.EqualsEqualsEqualsToken:
      return '==';
    case SyntaxKind.ExclamationEqualsEqualsToken:
      return '!=';
    case SyntaxKind.EqualsEqualsToken:
      return '==';
    case SyntaxKind.ExclamationEqualsToken:
      return '!=';
    default:
      return undefined;
  }
}

export function runtimeTypeTestSentence(kind: SyntaxKind): string | undefined {
  switch (kind) {
    case SyntaxKind.InstanceOfKeyword:
      return (
        '"instanceof" asks what a value is at run time. A struct on the GPU is its fields and ' +
        'nothing else — no type tag to read — and every call this file emits is resolved at ' +
        'compile time, so a base-typed value is its base. Give the struct a field saying which ' +
        'kind it holds, and branch on that.'
      );
    case SyntaxKind.InKeyword:
      return (
        '"in" asks which fields a value has at run time. A struct on the GPU has exactly the ' +
        'fields its type declares, known at compile time, so the answer is already in the type: ' +
        'write the field access.'
      );
    default:
      return undefined;
  }
}

export function isValueSensitive(kind: SyntaxKind): boolean {
  switch (kind) {
    case SyntaxKind.SlashToken:
    case SyntaxKind.PercentToken:
    case SyntaxKind.LessThanToken:
    case SyntaxKind.GreaterThanToken:
    case SyntaxKind.LessThanEqualsToken:
    case SyntaxKind.GreaterThanEqualsToken:
    case SyntaxKind.EqualsEqualsToken:
    case SyntaxKind.EqualsEqualsEqualsToken:
    case SyntaxKind.ExclamationEqualsToken:
    case SyntaxKind.ExclamationEqualsEqualsToken:
      return true;
    default:
      return false;
  }
}

export function isEqualityOperator(kind: SyntaxKind): boolean {
  switch (kind) {
    case SyntaxKind.EqualsEqualsEqualsToken:
    case SyntaxKind.ExclamationEqualsEqualsToken:
    case SyntaxKind.EqualsEqualsToken:
    case SyntaxKind.ExclamationEqualsToken:
      return true;
    default:
      return false;
  }
}
