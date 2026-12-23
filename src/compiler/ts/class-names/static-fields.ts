import type {
  ClassDeclaration,
  ClassLikeDeclaration,
  Node,
  PropertyDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isSetAccessorDeclaration,
  isClassDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { writtenMemberName, emittedMemberName } from './member-names.js';
import { isStaticMember } from './member-modifiers.js';
import { eachNamespaceStatement } from '../namespaces.js';
import { emittedNameOf, namespaceBeside, valueDeclaredIn } from '../declared-name.js';
import { staticConstName } from '../static-const-name.js';
import { fileRunTable } from '../source-file/run-state.js';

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

export interface NamedClass {
  readonly emitted: string;
  readonly name: string;
  readonly cls: ClassDeclaration;
}

const NAMED_CLASSES = new WeakMap<SourceFile, readonly NamedClass[]>();

export function namedClassesOf(sourceFile: SourceFile): readonly NamedClass[] {
  const cached = NAMED_CLASSES.get(sourceFile);
  if (cached !== undefined) return cached;
  const out: NamedClass[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt) => {
    if (!isClassDeclaration(stmt) || stmt.name === undefined) return;
    out.push({ emitted: emittedClassName(stmt)!, name: stmt.name.text, cls: stmt });
  });
  NAMED_CLASSES.set(sourceFile, out);
  return out;
}

export const emittedClassName = (cls: ClassLikeDeclaration): string | undefined =>
  cls.name === undefined ? undefined : emittedNameOf(cls, cls.name.text);

const classNamed = (owner: string, sourceFile: SourceFile): NamedClass | undefined =>
  namedClassesOf(sourceFile).find((c) => c.emitted === owner);

export const writtenOwner = (owner: string, sourceFile: SourceFile): string =>
  classNamed(owner, sourceFile)?.name ?? owner;

export const staticName = (owner: string, written: string, sourceFile: SourceFile): string =>
  staticConstName(writtenOwner(owner, sourceFile), emittedMemberName(written));

export const staticFieldDeclaration = (
  owner: string,
  emittedMember: string,
  sourceFile: SourceFile,
): PropertyDeclaration | undefined =>
  classNamed(owner, sourceFile)?.cls.members.find((m): m is PropertyDeclaration => {
    if (!isPropertyDeclaration(m) || !isStaticMember(m)) return false;
    const written = writtenMemberName(m.name);
    return written !== undefined && emittedMemberName(written) === emittedMember;
  });

export function mergedConstant(cls: ClassDeclaration, name: string): string | undefined {
  const merged = namespaceBeside(cls);
  const decl = merged === undefined ? undefined : valueDeclaredIn(merged, name);
  return decl !== undefined && isVariableDeclaration(decl) ? emittedNameOf(decl, name) : undefined;
}

function declaresEnumMember(owner: string, member: string, sourceFile: SourceFile): boolean {
  return sourceFile.statements.some(
    (st) =>
      isEnumDeclaration(st) &&
      st.name.text === owner &&
      st.members.some((m) => isIdentifier(m.name) && m.name.text === member),
  );
}

export function staticValueName(
  owner: string,
  emittedMember: string,
  sourceFile: SourceFile,
): string | undefined {
  const named = classNamed(owner, sourceFile);
  if (named === undefined) {
    return declaresEnumMember(owner, emittedMember, sourceFile)
      ? staticConstName(owner, emittedMember)
      : undefined;
  }
  return staticFieldDeclaration(owner, emittedMember, sourceFile) === undefined
    ? mergedConstant(named.cls, emittedMember)
    : staticConstName(named.name, emittedMember);
}

export function declaresStaticFunction(
  owner: string,
  written: string,
  sourceFile: SourceFile,
): boolean {
  return (
    classNamed(owner, sourceFile)?.cls.members.some(
      (m) =>
        (isMethodDeclaration(m) || isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m)) &&
        isStaticMember(m) &&
        writtenMemberName(m.name) === written,
    ) ?? false
  );
}
