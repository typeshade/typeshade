import { SyntaxKind } from 'typescript/ast';
import type {
  ClassElement,
  ClassLikeDeclaration,
  GetAccessorDeclaration,
  InterfaceDeclaration,
  MethodDeclaration,
  MethodSignatureDeclaration,
  Node,
  NodeArray,
  ParameterDeclaration,
  PropertyDeclaration,
  PropertySignatureDeclaration,
  SetAccessorDeclaration,
  SourceFile,
  TypeElement,
} from 'typescript/ast';
import {
  canHaveModifiers,
  isClassDeclaration,
  isClassExpression,
  isConstructorDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isParameterPropertyDeclaration,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { declaredNameOf } from '../syntax/declared-name.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { nameAt } from './name-at.js';
import { writtenTypeText } from './written-syntax.js';
import { fileRunTable } from '../source-file/run-state.js';

export type MemberDecl =
  | PropertyDeclaration
  | PropertySignatureDeclaration
  | GetAccessorDeclaration
  | SetAccessorDeclaration
  | MethodDeclaration
  | MethodSignatureDeclaration
  | ParameterDeclaration;

export type MemberOwner =
  { readonly cls: ClassLikeDeclaration | InterfaceDeclaration; readonly static: boolean } | 'value';

interface FileClasses {
  readonly subclasses: Map<Node, ClassLikeDeclaration[]>;
}
const fileClassesOf = fileRunTable<FileClasses>();
export function fileClasses(sourceFile: SourceFile): FileClasses {
  let found = fileClassesOf.get(sourceFile);
  if (found !== undefined) return found;
  const classes: FileClasses = { subclasses: new Map() };
  const all: ClassLikeDeclaration[] = [];
  const visit = (n: Node): void => {
    if (isClassDeclaration(n) || isClassExpression(n)) all.push(n);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  for (const c of all) {
    const base = baseClassOf(c);
    if (base === undefined) continue;
    const list = classes.subclasses.get(base);
    if (list === undefined) classes.subclasses.set(base, [c]);
    else list.push(c);
  }
  fileClassesOf.set(sourceFile, classes);
  found = classes;
  return found;
}

export function classAt(name: string, at: Node): ClassLikeDeclaration | undefined {
  const d = nameAt(name, at, 'value');
  return d !== null && d !== undefined && (isClassDeclaration(d) || isClassExpression(d))
    ? d
    : undefined;
}

export function baseClassOf(c: ClassLikeDeclaration): ClassLikeDeclaration | undefined {
  const e = c.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types[0];
  const target = e === undefined ? undefined : heritageTarget(e);
  if (target === undefined || !isIdentifier(target)) return undefined;
  return classAt(target.text, target);
}

export function isStaticMember(m: Node): boolean {
  return (
    canHaveModifiers(m) && (m.getModifiers() ?? []).some((k) => k.kind === SyntaxKind.StaticKeyword)
  );
}

export function memberIn(
  owner: Exclude<MemberOwner, 'value'>,
  name: string,
  sourceFile: SourceFile,
): MemberDecl | undefined {
  const classes = fileClasses(sourceFile);
  const declares = (c: ClassLikeDeclaration | InterfaceDeclaration): MemberDecl[] => {
    const out: MemberDecl[] = [];
    for (const m of c.members as NodeArray<ClassElement | TypeElement>) {
      if (isConstructorDeclaration(m)) {
        if (owner.static) continue;
        for (const p of m.parameters) {
          if (
            isIdentifier(p.name) &&
            p.name.text === name &&
            isParameterPropertyDeclaration(p, m) &&
            writtenTypeText(p, sourceFile) !== undefined
          ) {
            out.push(p);
          }
        }
        continue;
      }
      const written = declaredNameOf(m);
      if (written === undefined || !isIdentifier(written) || written.text !== name) continue;
      if (isStaticMember(m) !== owner.static) continue;
      if (
        isPropertyDeclaration(m) ||
        isPropertySignatureDeclaration(m) ||
        isGetAccessorDeclaration(m) ||
        isSetAccessorDeclaration(m) ||
        isMethodDeclaration(m) ||
        isMethodSignatureDeclaration(m)
      ) {
        out.push(m);
      }
    }
    return out;
  };
  const overridden = (c: Node, depth: number): boolean =>
    depth < 32 &&
    (classes.subclasses.get(c) ?? []).some(
      (s) => declares(s).length > 0 || overridden(s, depth + 1),
    );
  let c: ClassLikeDeclaration | InterfaceDeclaration | undefined = owner.cls;
  for (let depth = 0; c !== undefined && depth < 32; depth++) {
    const found = declares(c);
    if (found.length > 0) {
      if (overridden(c, 0)) return undefined;
      return found.find((m) => !isSetAccessorDeclaration(m)) ?? found[0];
    }
    if (isInterfaceDeclaration(c)) return undefined;
    c = baseClassOf(c);
  }
  return undefined;
}
