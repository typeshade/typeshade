import ts from 'typescript';
import { writtenMemberName, emittedMemberName } from './member-names.js';
import { isStaticMember } from './member-modifiers.js';
import { eachNamespaceStatement, qualifiedParts } from '../namespaces.js';
import { emittedNameOf, namespaceBeside, valueDeclaredIn } from '../declared-name.js';
import { staticConstName } from '../static-const-name.js';

const PRIVATE_STATICS = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

export function privateStaticFields(sourceFile: ts.SourceFile): ReadonlySet<string> {
  const cached = PRIVATE_STATICS.get(sourceFile);
  if (cached !== undefined) return cached;
  const out = new Set<string>();
  const walk = (n: ts.Node): void => {
    if (ts.isClassDeclaration(n) && n.name !== undefined) {
      for (const m of n.members) {
        if (ts.isPropertyDeclaration(m) && isStaticMember(m) && ts.isPrivateIdentifier(m.name)) {
          out.add(`${n.name.text}.${emittedMemberName(m.name.text)}`);
        }
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(sourceFile);
  PRIVATE_STATICS.set(sourceFile, out);
  return out;
}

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
  readonly staticName: string;
  readonly cls: ts.ClassDeclaration;
}

const NAMED_CLASSES = new WeakMap<ts.SourceFile, readonly NamedClass[]>();

export function namedClassesOf(sourceFile: ts.SourceFile): readonly NamedClass[] {
  const cached = NAMED_CLASSES.get(sourceFile);
  if (cached !== undefined) return cached;
  const found: Omit<NamedClass, 'staticName'>[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt) => {
    if (!ts.isClassDeclaration(stmt) || stmt.name === undefined) return;
    found.push({ emitted: qualifiedParts(stmt).join('_'), name: stmt.name.text, cls: stmt });
  });
  const out = found.map((c) => {
    const ofFile = valueDeclaredIn(sourceFile, c.name);
    const isShared =
      (ofFile !== undefined && ofFile !== c.cls) ||
      found.some((o) => o !== c && (o.name === c.name || o.emitted === c.name));
    return { ...c, staticName: isShared ? c.emitted : c.name };
  });
  NAMED_CLASSES.set(sourceFile, out);
  return out;
}

function classNamed(owner: string, sourceFile: ts.SourceFile): NamedClass | undefined {
  const classes = namedClassesOf(sourceFile);
  return classes.find((c) => c.emitted === owner) ?? classes.find((c) => c.staticName === owner);
}

export function mergedConstant(cls: ts.ClassDeclaration, name: string): string | undefined {
  const merged = namespaceBeside(cls);
  const decl = merged === undefined ? undefined : valueDeclaredIn(merged, name);
  return decl !== undefined && ts.isVariableDeclaration(decl)
    ? emittedNameOf(decl, name)
    : undefined;
}

export const staticOwnerNameOf = (emitted: string, sourceFile: ts.SourceFile): string =>
  namedClassesOf(sourceFile).find((c) => c.emitted === emitted)?.staticName ?? emitted;

export const staticNameOf = (
  cls: ts.ClassDeclaration,
  sourceFile: ts.SourceFile,
): string | undefined => namedClassesOf(sourceFile).find((c) => c.cls === cls)?.staticName;

export interface StaticValue {
  readonly holder: string;
  readonly emitted: string;
}

export function staticValueOf(
  owner: string,
  emittedMember: string,
  sourceFile: ts.SourceFile,
): StaticValue | undefined {
  const named = classNamed(owner, sourceFile);
  const holder = named === undefined ? owner : named.name;
  const isDeclared =
    named === undefined
      ? sourceFile.statements.some(
          (st) =>
            ts.isEnumDeclaration(st) &&
            st.name.text === owner &&
            st.members.some((m) => ts.isIdentifier(m.name) && m.name.text === emittedMember),
        )
      : named.cls.members.some((m) => {
          if (!ts.isPropertyDeclaration(m) || !isStaticMember(m)) return false;
          const written = writtenMemberName(m.name);
          return written !== undefined && emittedMemberName(written) === emittedMember;
        });
  const emitted = isDeclared
    ? staticConstName(holder, emittedMember)
    : named === undefined
      ? undefined
      : mergedConstant(named.cls, emittedMember);
  return emitted === undefined ? undefined : { holder, emitted };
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
