import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  ClassLikeDeclaration,
  Identifier,
  Node,
  PropertyDeclaration,
} from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { classHolding, staticBodiesThrough, type ClassAt } from '../../class-names/static-chain.js';
import { isStaticArrow } from '../../structs/field-function.js';
import { writtenUnder } from '../../syntax/written-under.js';

export type DeclarationOf = (id: Identifier) => Node | undefined;

export interface ClassName {
  readonly member: string;
  readonly isStatic: boolean;
  readonly isEmitted: boolean;
}

const holdsArrow = ({ initializer }: PropertyDeclaration): boolean =>
  initializer !== undefined && isStaticArrow(writtenUnder(initializer));

const LITERALS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.NumericLiteral,
  SyntaxKind.PrefixUnaryExpression,
  SyntaxKind.StringLiteral,
  SyntaxKind.TrueKeyword,
  SyntaxKind.FalseKeyword,
]);

const canHoldFunction = ({ initializer }: PropertyDeclaration): boolean =>
  initializer !== undefined && !LITERALS.has(writtenUnder(initializer).kind);

function namesOf(cls: ClassLikeDeclaration, holdsFields: boolean): ClassName[] {
  return cls.members.flatMap((m) => {
    const isValue = isPropertyDeclaration(m) || isGetAccessorDeclaration(m);
    if (!isMethodDeclaration(m) && !isValue) return [];
    if (isMethodDeclaration(m) && m.body === undefined) return [];
    const isStatic = isStaticMember(m);
    const written = writtenMemberName(m.name);
    if (written === undefined || (!isMethodDeclaration(m) && !isStatic)) return [];
    const isField = isPropertyDeclaration(m);
    const isCopied = isMethodDeclaration(m) || (isField && holdsArrow(m));
    const isEmitted = isCopied || (isField && (holdsFields || canHoldFunction(m)));
    return [{ member: emittedMemberName(written), isStatic, isEmitted }];
  });
}

const keyOf = ({ member, isStatic }: ClassName): string => (isStatic ? `static ${member}` : member);

const classThrough =
  (declarationOf: DeclarationOf): ClassAt =>
  (target) => {
    const name = isPropertyAccessExpression(target) ? target.name : target;
    return isIdentifier(name) ? declarationOf(name) : undefined;
  };

export function classNamesOf(
  cls: ClassDeclaration,
  declarationOf: DeclarationOf,
): {
  readonly own: readonly ClassName[];
  readonly inherited: readonly ClassName[];
} {
  const bodies = staticBodiesThrough(cls, classThrough(declarationOf));
  const own = namesOf(cls, true);
  const declared = new Set(own.map(keyOf));
  const inherited: ClassName[] = [];
  for (const body of bodies.slice(1)) {
    for (const name of namesOf(body, classHolding(bodies, body) === cls)) {
      if (declared.has(keyOf(name))) continue;
      declared.add(keyOf(name));
      inherited.push(name);
    }
  }
  return { own: own.filter((name) => name.isEmitted), inherited };
}
