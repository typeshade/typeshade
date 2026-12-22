import type { ClassLikeDeclaration, Node, PropertyDeclaration, SourceFile } from 'typescript/ast';
import { isClassDeclaration, isPrivateIdentifier, isPropertyDeclaration } from 'typescript/ast/is';
import { writtenMemberName, emittedMemberName } from './member-names.js';
import { isStaticMember } from './member-modifiers.js';
import { fileRunTable } from '../source-file/run-state.js';

const PRIVATE_STATICS = fileRunTable<ReadonlySet<string>>();

export function privateStaticFields(sourceFile: SourceFile): ReadonlySet<string> {
  const cached = PRIVATE_STATICS.get(sourceFile);
  if (cached !== undefined) return cached;
  const out = new Set<string>();
  const walk = (n: Node): void => {
    if (isClassDeclaration(n) && n.name !== undefined) {
      for (const m of n.members) {
        if (isPropertyDeclaration(m) && isStaticMember(m) && isPrivateIdentifier(m.name)) {
          out.add(`${n.name.text}.${emittedMemberName(m.name.text)}`);
        }
      }
    }
    n.forEachChild(walk);
  };
  walk(sourceFile);
  PRIVATE_STATICS.set(sourceFile, out);
  return out;
}

export function shadowedStaticFields(cls: ClassLikeDeclaration): Set<PropertyDeclaration> {
  const seen = new Set<string>();
  const out = new Set<PropertyDeclaration>();
  for (const m of cls.members) {
    if (!isPropertyDeclaration(m) || !isStaticMember(m)) continue;
    const written = writtenMemberName(m.name);
    if (written === undefined) continue;
    const emitted = emittedMemberName(written);
    if (seen.has(emitted)) out.add(m);
    seen.add(emitted);
  }
  return out;
}

const STATIC_DECLS = fileRunTable<ReadonlyMap<string, PropertyDeclaration>>();

export function staticFieldDeclarations(
  sourceFile: SourceFile,
): ReadonlyMap<string, PropertyDeclaration> {
  const cached = STATIC_DECLS.get(sourceFile);
  if (cached !== undefined) return cached;
  const out = new Map<string, PropertyDeclaration>();
  const walk = (n: Node): void => {
    if (isClassDeclaration(n) && n.name !== undefined) {
      for (const m of n.members) {
        if (!isPropertyDeclaration(m) || !isStaticMember(m)) continue;
        const written = writtenMemberName(m.name);
        if (written !== undefined) out.set(`${n.name.text}.${written}`, m);
      }
    }
    n.forEachChild(walk);
  };
  walk(sourceFile);
  STATIC_DECLS.set(sourceFile, out);
  return out;
}
