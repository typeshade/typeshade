import type { SourceSpan } from '../../../core/ir/span.js';

export interface KernelInlineGap {
  readonly fn: string;
  readonly why: 'return' | 'header' | 'order' | 'effect';
  readonly effect?: string | undefined;
  readonly at?: SourceSpan | undefined;
}

export function gapSentence(
  { why, effect }: Pick<KernelInlineGap, 'why' | 'effect'>,
  array: string,
  written: string,
): string {
  switch (why) {
    case 'effect':
      return `A method on ${array} is in a part of an expression that may not run, which is not supported yet where its function has an effect: it ${effect!}. Declare a variable for its value first, and call the method inside an "if", as in "let r = 0.; if (c) { r = xs.reduce(...); }".`;
    case 'return':
      return `A method on ${array} hands its elements to a function that returns from inside its body${written}: end it with one return.`;
    case 'header':
      return `A method on ${array} is called in a loop's header, where it would run on every iteration. Read it into a const before the loop.`;
    case 'order':
      return `A method on ${array} is in a part of an expression that may not run, after a part that writes what its function reads, which is not supported yet. Take the parts before it in a const each, and call the method inside an "if", as in "const a = next(); let r = 0.; if (c) { r = xs.reduce(...); }".`;
  }
}
