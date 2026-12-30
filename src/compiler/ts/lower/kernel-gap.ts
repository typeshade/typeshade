import type { Expr } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { KERNEL_LOOPS } from './array-methods/loop-limits.js';

export interface MethodInPart {
  readonly call: Expr & { op: 'call' };
  readonly effect: string | undefined;
  readonly isAfterEffect: boolean;
  readonly isWithinArm: boolean;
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

function advice({ call, isAfterEffect, isWithinArm }: MethodInPart): string {
  const start = `let r = ${startOf(call.type)};`;
  const run = `r = xs.${(call.declRef && KERNEL_LOOPS.get(call.declRef)) ?? 'reduce'}(...);`;
  const inIf = 'and call the method inside an "if", as in';
  if (isWithinArm) {
    const ifs = 'Write each choice around it as an "if", from the outside in,';
    return isAfterEffect
      ? `${ifs} with the parts before it in a const each where they run, ${inIf} "${start} if (c) { const a = next(); if (d) { ${run} } }".`
      : `${ifs} ${inIf} "${start} if (c) { if (d) { ${run} } }".`;
  }
  return isAfterEffect
    ? `Take the parts before it in a const each, ${inIf} "const a = next(); ${start} if (c) { ${run} }".`
    : `Declare a variable for its value first, ${inIf} "${start} if (c) { ${run} }".`;
}

function partSentence(array: string, part: MethodInPart): string {
  const { effect } = part;
  const where = effect === undefined ? ', after a part that writes what its function reads,' : ',';
  const why = effect === undefined ? '' : ` where its function has an effect: it ${effect}`;
  return `A method on ${array} is in a part of an expression that may not run${where} which is not supported yet${why}. ${advice(part)}`;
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
