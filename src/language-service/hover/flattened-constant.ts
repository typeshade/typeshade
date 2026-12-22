import ts from 'typescript';
import type { DeclaredSymbol } from '../../compiler/ts/symbols.js';
import { nodeAt } from './node-at.js';
import { readsFromCompiler } from './symbol-lookup.js';

export function isFlattenedConstant(
  kind: DeclaredSymbol['kind'],
  sourceFile: ts.SourceFile,
  start: number,
): boolean {
  const name = nodeAt(sourceFile, start);
  return kind === 'const' && name !== undefined && !readsFromCompiler('const', name);
}

const DEPTH: ReadonlyMap<string, number> = new Map([
  ...['<', '(', '{', '['].map((open) => [open, 1] as const),
  ...['>', ')', '}', ']'].map((close) => [close, -1] as const),
]);

export function writtenNameLine(quickInfo: ts.QuickInfo, type: string): string {
  const parts = quickInfo.displayParts ?? [];
  let depth = 0;
  const colon = parts.findIndex((p) => {
    depth += DEPTH.get(p.text) ?? 0;
    return p.text === ':' && depth === 0;
  });
  if (colon < 0) return ts.displayPartsToString(parts);
  return `${ts.displayPartsToString(parts.slice(0, colon))}: ${type}`;
}
