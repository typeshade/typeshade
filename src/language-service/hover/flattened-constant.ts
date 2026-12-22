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

export function writtenNameLine(quickInfo: ts.QuickInfo, type: string): string {
  const parts = quickInfo.displayParts ?? [];
  const colon = parts.findIndex((p) => p.kind === 'punctuation' && p.text === ':');
  if (colon < 0) return ts.displayPartsToString(parts);
  return `${ts.displayPartsToString(parts.slice(0, colon))}: ${type}`;
}
