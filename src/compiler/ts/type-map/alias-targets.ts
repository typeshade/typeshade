import type { SourceFile, TypeNode } from 'typescript/ast';
import { isTypeAliasDeclaration, isTypeLiteralNode } from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';

export function aliasTargetsOf(sourceFile: SourceFile): ReadonlyMap<string, TypeNode> {
  const cached = ALIAS_CACHE.get(sourceFile);
  if (cached) return cached;
  const out = new Map<string, TypeNode>();
  for (const stmt of sourceFile.statements) {
    if (!isTypeAliasDeclaration(stmt)) continue;
    if (isTypeLiteralNode(stmt.type)) continue;
    if ((stmt.typeParameters?.length ?? 0) > 0) continue;
    if (!out.has(stmt.name.text)) out.set(stmt.name.text, stmt.type);
  }
  ALIAS_CACHE.set(sourceFile, out);
  return out;
}

const ALIAS_CACHE = fileRunTable<ReadonlyMap<string, TypeNode>>();
