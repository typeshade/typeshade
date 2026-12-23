import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { THIS_CAPTURE, type LoweringScope } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { capturedName } from '../local-functions/captures.js';
import { CallersObject } from '../this-owner.js';
import { declarationOf } from '../closures.js';

export function placeKey(e: Expression, scope: LoweringScope): CaptureKey | undefined {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  if (x.kind === SyntaxKind.ThisKeyword || x.kind === SyntaxKind.SuperKeyword) {
    return scope.resolve('this') !== undefined ? THIS_CAPTURE : undefined;
  }
  return isIdentifier(x) ? declarationOf(x) : undefined;
}

export function rootKey(e: Expression, scope: LoweringScope): CaptureKey | undefined {
  let x = e;
  for (;;) {
    while (isParenthesizedExpression(x)) x = x.expression;
    if (isPropertyAccessExpression(x) || isElementAccessExpression(x)) x = x.expression;
    else break;
  }
  return x === e ? undefined : placeKey(x, scope);
}

export const keyName = (k: CaptureKey): string => (k === THIS_CAPTURE ? 'this' : capturedName(k));

export const keyId = (k: CaptureKey): string =>
  k === THIS_CAPTURE || k instanceof CallersObject ? 'this' : String(k.pos);
