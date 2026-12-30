import type { SourceSpan } from '../../../core/ir/span.js';

export interface KernelInlineGap {
  readonly fn: string;
  readonly why: 'return' | 'header';
  readonly at?: SourceSpan | undefined;
}

export function gapSentence(gap: KernelInlineGap, array: string, written: string): string {
  switch (gap.why) {
    case 'return':
      return `A method on ${array} hands its elements to a function that returns from inside its body${written}: end it with one return.`;
    case 'header':
      return `A method on ${array} is called in a loop's header, where it would run on every iteration. Read it into a const before the loop.`;
  }
}
