export interface LiteralOne {
  readonly kind: 'one';
}

export const ONE: LiteralOne = { kind: 'one' };

export const isLiteralOne = (x: object): x is LiteralOne => x === ONE;
