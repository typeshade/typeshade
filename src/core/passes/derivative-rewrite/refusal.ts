import type { UniformityViolation } from '../uniformity.js';

export type DerivativeRewriteReason =
  | { readonly kind: 'memory'; readonly name: string }
  | { readonly kind: 'host-write'; readonly name: string }
  | { readonly kind: 'atomic' }
  | { readonly kind: 'subgroup' }
  | { readonly kind: 'log' }
  | { readonly kind: 'loop-trips' }
  | { readonly kind: 'no-gradient'; readonly texture: string; readonly what: 'depth' | '1d' }
  | { readonly kind: 'loop-variant' }
  | { readonly kind: 'capture' }
  | { readonly kind: 'rounds'; readonly most: number }
  | { readonly kind: 'other' };

export function reasonKey(v: Pick<UniformityViolation, 'callee' | 'span'>): string {
  return `${v.callee}@${v.span === undefined ? '-' : `${v.span.start}:${v.span.length}`}`;
}

export class Refusal extends Error {
  constructor(readonly reason: DerivativeRewriteReason) {
    super(`derivative rewrite refused: ${reason.kind}`);
  }
}

export const refuse = (reason: DerivativeRewriteReason): never => {
  throw new Refusal(reason);
};
