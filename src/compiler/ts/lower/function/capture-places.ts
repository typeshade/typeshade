import { ts } from '../../api/index.js';
import { THIS_CAPTURE, type LoweringScope } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { capturedName } from '../local-functions/captures.js';
import { declarationOf } from '../closures.js';

export function placeKey(e: ts.Expression, scope: LoweringScope): CaptureKey | undefined {
  let x = e;
  while (ts.isParenthesizedExpression(x)) x = x.expression;
  if (x.kind === ts.SyntaxKind.ThisKeyword || x.kind === ts.SyntaxKind.SuperKeyword) {
    return scope.resolve('this') !== undefined ? THIS_CAPTURE : undefined;
  }
  return ts.isIdentifier(x) ? declarationOf(x) : undefined;
}

export function rootKey(e: ts.Expression, scope: LoweringScope): CaptureKey | undefined {
  let x = e;
  for (;;) {
    while (ts.isParenthesizedExpression(x)) x = x.expression;
    if (ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x)) x = x.expression;
    else break;
  }
  return x === e ? undefined : placeKey(x, scope);
}

export const keyName = (k: CaptureKey): string => (k === THIS_CAPTURE ? 'this' : capturedName(k));

export const keyId = (k: CaptureKey): string => (k === THIS_CAPTURE ? 'this' : String(k.pos));
