import ts from 'typescript';
import { writtenMemberName, emittedMemberName } from './member-names.js';
import { isStaticMember } from './member-modifiers.js';
import { eachNamespaceStatement } from '../namespaces.js';
import { emittedNameOf, namespaceBeside, valueDeclaredIn } from '../declared-name.js';
import { staticConstName } from '../static-const-name.js';

export function shadowedStaticFields(cls: ts.ClassLikeDeclaration): Set<ts.PropertyDeclaration> {
  const seen = new Set<string>();
  const out = new Set<ts.PropertyDeclaration>();
  for (const m of cls.members) {
    if (!ts.isPropertyDeclaration(m) || !isStaticMember(m)) continue;
    const written = writtenMemberName(m.name);
    if (written === undefined) continue;
    const emitted = emittedMemberName(written);
    if (seen.has(emitted)) out.add(m);
    seen.add(emitted);
  }
  return out;
}

const STATIC_DECLS = new WeakMap<ts.SourceFile, ReadonlyMap<string, ts.PropertyDeclaration>>();

export function staticFieldDeclarations(
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, ts.PropertyDeclaration> {
  const cached = STATIC_DECLS.get(sourceFile);
  if (cached !== undefined) return cached;
  const out = new Map<string, ts.PropertyDeclaration>();
  const walk = (n: ts.Node): void => {
    if (ts.isClassDeclaration(n) && n.name !== undefined) {
      for (const m of n.members) {
        if (!ts.isPropertyDeclaration(m) || !isStaticMember(m)) continue;
        const written = writtenMemberName(m.name);
        if (written !== undefined) out.set(`${n.name.text}.${written}`, m);
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(sourceFile);
  STATIC_DECLS.set(sourceFile, out);
  return out;
}

export interface NamedClass {
  readonly emitted: string;
  readonly name: string;
  readonly cls: ts.ClassDeclaration;
}

const NAMED_CLASSES = new WeakMap<ts.SourceFile, readonly NamedClass[]>();

export function namedClassesOf(sourceFile: ts.SourceFile): readonly NamedClass[] {
  const cached = NAMED_CLASSES.get(sourceFile);
  if (cached !== undefined) return cached;
  const out: NamedClass[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt) => {
    if (!ts.isClassDeclaration(stmt) || stmt.name === undefined) return;
    out.push({ emitted: emittedClassName(stmt)!, name: stmt.name.text, cls: stmt });
  });
  NAMED_CLASSES.set(sourceFile, out);
  return out;
}

export const emittedClassName = (cls: ts.ClassLikeDeclaration): string | undefined =>
  cls.name === undefined ? undefined : emittedNameOf(cls, cls.name.text);

const classNamed = (owner: string, sourceFile: ts.SourceFile): NamedClass | undefined =>
  namedClassesOf(sourceFile).find((c) => c.emitted === owner);

export const writtenOwner = (owner: string, sourceFile: ts.SourceFile): string =>
  classNamed(owner, sourceFile)?.name ?? owner;

export const staticName = (owner: string, written: string, sourceFile: ts.SourceFile): string =>
  staticConstName(writtenOwner(owner, sourceFile), emittedMemberName(written));

export const staticFieldDeclaration = (
  owner: string,
  emittedMember: string,
  sourceFile: ts.SourceFile,
): ts.PropertyDeclaration | undefined =>
  classNamed(owner, sourceFile)?.cls.members.find((m): m is ts.PropertyDeclaration => {
    if (!ts.isPropertyDeclaration(m) || !isStaticMember(m)) return false;
    const written = writtenMemberName(m.name);
    return written !== undefined && emittedMemberName(written) === emittedMember;
  });

export function mergedConstant(cls: ts.ClassDeclaration, name: string): string | undefined {
  const merged = namespaceBeside(cls);
  const decl = merged === undefined ? undefined : valueDeclaredIn(merged, name);
  return decl !== undefined && ts.isVariableDeclaration(decl)
    ? emittedNameOf(decl, name)
    : undefined;
}

function declaresEnumMember(owner: string, member: string, sourceFile: ts.SourceFile): boolean {
  return sourceFile.statements.some(
    (st) =>
      ts.isEnumDeclaration(st) &&
      st.name.text === owner &&
      st.members.some((m) => ts.isIdentifier(m.name) && m.name.text === member),
  );
}

export function staticValueName(
  owner: string,
  emittedMember: string,
  sourceFile: ts.SourceFile,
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
  sourceFile: ts.SourceFile,
): boolean {
  return (
    classNamed(owner, sourceFile)?.cls.members.some(
      (m) =>
        (ts.isMethodDeclaration(m) || ts.isAccessor(m)) &&
        isStaticMember(m) &&
        writtenMemberName(m.name) === written,
    ) ?? false
  );
}
