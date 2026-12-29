import type { SourceFile } from 'typescript/ast';
import { isEnumDeclaration } from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';

export function enumNamesOf(sourceFile: SourceFile): ReadonlySet<string> {
  const cached = ENUM_CACHE.get(sourceFile);
  if (cached) return cached;
  const out = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (isEnumDeclaration(stmt)) out.add(stmt.name.text);
  }
  ENUM_CACHE.set(sourceFile, out);
  return out;
}

const ENUM_CACHE = fileRunTable<ReadonlySet<string>>();
