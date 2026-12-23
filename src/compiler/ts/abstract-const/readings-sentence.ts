import type { Expression, Node } from 'typescript/ast';
import { provenI32Minimum, type Reading } from './reading.js';
import { reachesAbsOfI32, type MinimumReads } from './i32-minimum.js';
import { skipParenNodes } from './written-syntax.js';
import { authoredText } from './authored-text.js';
import { isFloatConversion } from './float-taken.js';

export function readingsSentenceOf(
  r: {
    readonly node: Expression;
    readonly operator: string;
    readonly written?: string;
    readonly readings: { readonly u32: number; readonly ts: number; readonly unproven?: boolean };
  },
  remedy: string,
): string {
  const text = authoredText(skipParenNodes(r.node));
  const reader =
    r.written === undefined ? `"${r.operator}"` : `"${r.operator}" written for ${r.written}`;
  if (r.readings.unproven === true) {
    return (
      `The compiler cannot prove that the u32 bits and the TypeScript value of "${text}" ` +
      `agree, so the ${reader} does not say which value it means. ${remedy}`
    ).trimEnd();
  }
  return (
    `"${text}" is ${String(r.readings.u32)} on its u32 bits and ${String(r.readings.ts)} in ` +
    `TypeScript, so the ${reader} does not say which value it means. ${remedy}`
  );
}

export const absOfI32Minimum = (
  r: {
    readonly operator: string;
    readonly operation?: Node;
    readonly readings: { readonly ts: number; readonly unproven?: boolean };
  },
  all: readonly Reading[],
  reads: MinimumReads,
): boolean =>
  r.operator === 'abs'
    ? [r.readings, ...all].some((x) => x.unproven === true || (x.ts | 0) === -2147483648)
    : isFloatConversion(r.operator) &&
      r.operation !== undefined &&
      reachesAbsOfI32(r.operation, reads) &&
      all.length > 0 &&
      all.every(provenI32Minimum);
