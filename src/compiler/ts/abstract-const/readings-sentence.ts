import { NodeFlags } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import { isVariableDeclaration, isVariableDeclarationList } from 'typescript/ast/is';
import { provenI32Minimum, type Reading } from './reading.js';
import { reachesAbsOfI32, type MinimumReads } from './i32-minimum.js';
import { skipParenNodes } from './written-syntax.js';
import { declarationOf } from './declaration-of.js';

export function readingsSentenceOf(
  r: {
    readonly node: Expression;
    readonly operator: string;
    readonly readings: { readonly u32: number; readonly ts: number; readonly unproven?: boolean };
  },
  remedy: string,
): string {
  const text = skipParenNodes(r.node).getText().replace(/\s+/g, ' ');
  if (r.readings.unproven === true) {
    return (
      `The compiler cannot prove that the u32 bits and the TypeScript value of "${text}" ` +
      `agree, so the "${r.operator}" does not say which value it means. ${remedy}`
    );
  }
  return (
    `"${text}" is ${String(r.readings.u32)} on its u32 bits and ${String(r.readings.ts)} in ` +
    `TypeScript, so the "${r.operator}" does not say which value it means. ${remedy}`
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
    : r.operator === 'f32()' &&
      r.operation !== undefined &&
      reachesAbsOfI32(r.operation, reads) &&
      all.length > 0 &&
      all.every(provenI32Minimum);

export function declaredWith(name: string, at: Node, type: string): string | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !isVariableDeclaration(d) || d.initializer === undefined) return undefined;
  const list = d.parent;
  const keyword = isVariableDeclarationList(list) && list.flags & NodeFlags.Const ? 'const' : 'let';
  return `${keyword} ${name}: ${type} = ${d.initializer.getText().replace(/\s+/g, ' ')}`;
}

export function readingsRemedy(
  r: { readonly node: Expression; readonly target: boolean },
  type: 'u32' | 'i32' | null,
): string {
  const text = skipParenNodes(r.node).getText().replace(/\s+/g, ' ');
  if (r.target) {
    if (type === null) return `Declare "${text}" with u32 or i32 to choose its value.`;
    const line = declaredWith(text, r.node, type);
    return line === undefined
      ? `Declare "${text}" with ${type} to choose its value.`
      : `Write "${line}" for the ${type} value.`;
  }
  return type === null
    ? `Write u32(…) or i32(…) around "${text}" to choose its value.`
    : `Write "${type}(${text})" for the ${type} value.`;
}
