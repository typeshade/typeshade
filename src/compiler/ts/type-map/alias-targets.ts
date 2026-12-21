import { ts } from '../api/index.js';

export function aliasTargetsOf(sourceFile: ts.SourceFile): ReadonlyMap<string, ts.TypeNode> {
  const cached = ALIAS_CACHE.get(sourceFile);
  if (cached) return cached;
  const out = new Map<string, ts.TypeNode>();
  for (const stmt of sourceFile.statements) {
    if (!ts.isTypeAliasDeclaration(stmt)) continue;
    if (ts.isTypeLiteralNode(stmt.type)) continue;
    if ((stmt.typeParameters?.length ?? 0) > 0) continue;
    if (!out.has(stmt.name.text)) out.set(stmt.name.text, stmt.type);
  }
  ALIAS_CACHE.set(sourceFile, out);
  return out;
}

const ALIAS_CACHE = new WeakMap<ts.SourceFile, ReadonlyMap<string, ts.TypeNode>>();
