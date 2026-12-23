import type { SourceFile } from 'typescript/ast';
import type { DeclaredSymbol } from '../../compiler/ts/symbols.js';
import type { QuickInfo } from '../quick-info/quick-info.js';
import { nodeAt } from './node-at.js';
import { readsFromCompiler } from './symbol-lookup.js';

export function isFlattenedConstant(
  kind: DeclaredSymbol['kind'],
  sourceFile: SourceFile,
  start: number,
): boolean {
  const name = nodeAt(sourceFile, start);
  return kind === 'const' && name !== undefined && !readsFromCompiler('const', name);
}

export const writtenNameLine = (
  { valueName, display }: Pick<QuickInfo, 'valueName' | 'display'>,
  type: string,
): string => (valueName === undefined ? display : `${valueName}: ${type}`);
