import ts from 'typescript';

export function bitRootValue(k: ts.SyntaxKind, ua: number, ub: number): number {
  return k === ts.SyntaxKind.BarToken
    ? (ua | ub) >>> 0
    : k === ts.SyntaxKind.AmpersandToken
      ? (ua & ub) >>> 0
      : k === ts.SyntaxKind.CaretToken
        ? (ua ^ ub) >>> 0
        : k === ts.SyntaxKind.LessThanLessThanToken
          ? (ua << (ub & 31)) >>> 0
          : ua >>> (ub & 31);
}

export function operatorValue(k: ts.SyntaxKind, x: number, y: number, unsigned: boolean): number {
  switch (k) {
    case ts.SyntaxKind.PlusToken:
      return unsigned ? (x + y) >>> 0 : x + y;
    case ts.SyntaxKind.MinusToken:
      return unsigned ? (x - y) >>> 0 : x - y;
    case ts.SyntaxKind.AsteriskToken:
      return unsigned ? Math.imul(x, y) >>> 0 : x * y;
    case ts.SyntaxKind.BarToken:
      return unsigned ? (x | y) >>> 0 : x | y;
    case ts.SyntaxKind.AmpersandToken:
      return unsigned ? (x & y) >>> 0 : x & y;
    case ts.SyntaxKind.CaretToken:
      return unsigned ? (x ^ y) >>> 0 : x ^ y;
    case ts.SyntaxKind.LessThanLessThanToken:
      return unsigned ? (x << (y & 31)) >>> 0 : x << (y & 31);
    default:
      return unsigned ? x >>> (y & 31) : x >> (y & 31);
  }
}
