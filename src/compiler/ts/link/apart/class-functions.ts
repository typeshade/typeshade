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
  isSetAccessorDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import {
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../../class-names/member-names.js';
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
    if (!isMethodDeclaration(m) && !isValue && !isSetAccessorDeclaration(m)) return [];
    const isStatic = isStaticMember(m);
    const written = writtenMemberName(m.name);
    if (written === undefined || (!isMethodDeclaration(m) && !isStatic)) return [];
    if (isInherited && isPrivateName(written)) return [];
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
      return found.initializer === undefined ? [] : classesOf(found.initializer);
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
  const inherited: ClassName[] = [];
  const pending = basesOf(cls, declarationOf);
  for (let base = pending.shift(); base !== undefined; base = pending.shift()) {
    if (seen.has(base)) continue;
    seen.add(base);
    inherited.push(...namesOf(base, true));
    pending.push(...basesOf(base, declarationOf));
  }
  return { own: namesOf(cls, false), inherited };
}
