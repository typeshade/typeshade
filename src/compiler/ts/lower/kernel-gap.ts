import type { Expr } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { KERNEL_LOOPS } from './array-methods/loop-limits.js';

export interface MethodInPart {
  readonly call: Expr & { op: 'call' };
  readonly effect: string | undefined;
  readonly isAfterEffect: boolean;
}

export type KernelInlineGap = { readonly at?: SourceSpan | undefined } & (
  | { readonly fn: string; readonly why: 'return' | 'header' }
  | { readonly fn: string; readonly why: 'part'; readonly part: MethodInPart }
);

function startOf(type: ShaderType): string {
  if (type.kind !== 'scalar') return 'start';
  if (type.scalar === 'bool') return 'false';
  if (type.scalar === 'f32') return '0.';
  return type.scalar === 'i32' || type.scalar === 'u32' ? '0' : 'start';
}

function partSentence(array: string, { call, effect, isAfterEffect }: MethodInPart): string {
  const method = call.declRef && KERNEL_LOOPS.get(call.declRef);
  const form = `let r = ${startOf(call.type)}; if (c) { r = xs.${method ?? 'reduce'}(...); }`;
  const where = effect === undefined ? ', after a part that writes what its function reads,' : ',';
  const why = effect === undefined ? '' : ` where its function has an effect: it ${effect}`;
  const [first, example] = isAfterEffect
    ? ['Take the parts before it in a const each', `const a = next(); ${form}`]
    : ['Declare a variable for its value first', form];
  return `A method on ${array} is in a part of an expression that may not run${where} which is not supported yet${why}. ${first}, and call the method inside an "if", as in "${example}".`;
}

export function gapSentence(gap: KernelInlineGap, array: string, written: string): string {
  switch (gap.why) {
    case 'part':
      return partSentence(array, gap.part);
    case 'return':
      return `A method on ${array} hands its elements to a function that returns from inside its body${written}: end it with one return.`;
    case 'header':
      return `A method on ${array} is called in a loop's header, where it would run on every iteration. Read it into a const before the loop.`;
  }
}
