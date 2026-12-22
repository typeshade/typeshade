import { SyntaxKind } from 'typescript/ast';

export function bitRootValue(k: SyntaxKind, ua: number, ub: number): number {
  return k === SyntaxKind.BarToken
    ? (ua | ub) >>> 0
    : k === SyntaxKind.AmpersandToken
      ? (ua & ub) >>> 0
      : k === SyntaxKind.CaretToken
        ? (ua ^ ub) >>> 0
        : k === SyntaxKind.LessThanLessThanToken
          ? (ua << (ub & 31)) >>> 0
          : ua >>> (ub & 31);
}

export function operatorValue(k: SyntaxKind, x: number, y: number, unsigned: boolean): number {
  switch (k) {
    case SyntaxKind.PlusToken:
      return unsigned ? (x + y) >>> 0 : x + y;
    case SyntaxKind.MinusToken:
      return unsigned ? (x - y) >>> 0 : x - y;
    case SyntaxKind.AsteriskToken:
      return unsigned ? Math.imul(x, y) >>> 0 : x * y;
    case SyntaxKind.BarToken:
      return unsigned ? (x | y) >>> 0 : x | y;
    case SyntaxKind.AmpersandToken:
      return unsigned ? (x & y) >>> 0 : x & y;
    case SyntaxKind.CaretToken:
      return unsigned ? (x ^ y) >>> 0 : x ^ y;
    case SyntaxKind.LessThanLessThanToken:
      return unsigned ? (x << (y & 31)) >>> 0 : x << (y & 31);
    default:
      return unsigned ? x >>> (y & 31) : x >> (y & 31);
  }
}
