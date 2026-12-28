import { SyntaxKind } from 'typescript/ast';
import type {
  ClassLikeDeclaration,
  Expression,
  Identifier,
  Node,
  PropertyDeclaration,
} from 'typescript/ast';
import {
  isCallExpression,
  isClassLikeDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { mixinClassOf } from '../../mixins.js';
import { isStaticArrow } from '../../structs/field-function.js';
import { heritageTarget } from '../../syntax/heritage-target.js';
import { writtenUnder } from '../../syntax/written-under.js';

export type DeclarationOf = (id: Identifier) => Node | undefined;

export interface ClassName {
  readonly member: string;
  readonly isStatic: boolean;
  readonly isEmitted: boolean;
}

const holdsArrow = ({ initializer }: PropertyDeclaration): boolean =>
  initializer !== undefined && isStaticArrow(writtenUnder(initializer));

function namesOf(cls: ClassLikeDeclaration, isInherited: boolean): ClassName[] {
  return cls.members.flatMap((m) => {
    const isValue = isPropertyDeclaration(m) || isGetAccessorDeclaration(m);
    if (!isMethodDeclaration(m) && !isValue) return [];
    if (isMethodDeclaration(m) && m.body === undefined) return [];
    const isStatic = isStaticMember(m);
    const written = writtenMemberName(m.name);
    if (written === undefined || (!isMethodDeclaration(m) && !isStatic)) return [];
    const isField = isPropertyDeclaration(m);
    const isCopied = isMethodDeclaration(m) || (isField && holdsArrow(m));
    const isEmitted = isCopied || (isField && !isInherited);
    return [{ member: emittedMemberName(written), isStatic, isEmitted }];
  });
}

function basesOf(cls: ClassLikeDeclaration, declarationOf: DeclarationOf): ClassLikeDeclaration[] {
  const classesOf = (target: Expression): ClassLikeDeclaration[] => {
    if (isCallExpression(target)) {
      const made = mixinClassOf(target);
      return [...(made === undefined ? [] : [made]), ...target.arguments.flatMap(classesOf)];
    }
    const name = isPropertyAccessExpression(target) ? target.name : target;
    const found = isIdentifier(name) ? declarationOf(name) : undefined;
    if (found === undefined) return [];
    if (isVariableDeclaration(found)) {
      return found.initializer ? classesOf(found.initializer) : [];
    }
    return isClassLikeDeclaration(found) ? [found] : [];
  };
  const element = cls.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types[0];
  return element === undefined ? [] : classesOf(heritageTarget(element) as Expression);
}

export function classNamesOf(
  cls: ClassLikeDeclaration,
  declarationOf: DeclarationOf,
): {
  readonly own: readonly ClassName[];
  readonly inherited: readonly ClassName[];
} {
  const seen = new Set<ClassLikeDeclaration>([cls]);
  const own = namesOf(cls, false);
  const declared = new Set(own.map((name) => name.member));
  const inherited: ClassName[] = [];
  const pending = basesOf(cls, declarationOf);
  for (let base = pending.shift(); base !== undefined; base = pending.shift()) {
    if (seen.has(base)) continue;
    seen.add(base);
    for (const name of namesOf(base, true)) {
      if (declared.has(name.member)) continue;
      declared.add(name.member);
      inherited.push(name);
    }
    pending.push(...basesOf(base, declarationOf));
  }
  const isEmitted = (name: ClassName): boolean => name.isEmitted;
  return { own: own.filter(isEmitted), inherited: inherited.filter(isEmitted) };
}
