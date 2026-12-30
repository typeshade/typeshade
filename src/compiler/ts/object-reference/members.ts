// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ConstructorDeclaration,
  Expression,
  GetAccessorDeclaration,
  MethodDeclaration,
  Node,
  PropertyAccessExpression,
  PropertyDeclaration,
  SetAccessorDeclaration,
  SourceFile,
  TypeNode,
} from 'typescript/ast';
import {
  findAncestor,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isLiteralTypeNode,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import {
  baseNameOf,
  everyLevel,
  extending,
  inStaticMember,
  isStatic,
  lineOf,
  linesThrough,
  memberOf,
  membersOf,
  nearest,
  ownerNamed,
  type Line,
  type Owner,
} from './class-lines.js';
import { isFieldOfALiteral, literalMembersNamed } from './literal-members.js';
import { namesATypeParameter } from './places.js';
import { functionHeldBy, returnsThis } from '../class-names/method-shape.js';
import type { Reader } from '../source-types.js';
import { elementType, type SourceType } from '../source-types/element-type.js';
import { membersNamed } from '../source-types/members.js';

type Kind = 'method' | 'get' | 'set';

export type Running = MethodDeclaration | GetAccessorDeclaration | SetAccessorDeclaration;

function presentType(type: TypeNode): TypeNode {
  let at = type;
  while (isParenthesizedTypeNode(at)) at = at.type;
  if (!isUnionTypeNode(at)) return at;
  const present = at.types.filter(
    (t) =>
      t.kind !== SyntaxKind.UndefinedKeyword &&
      !(isLiteralTypeNode(t) && t.literal.kind === SyntaxKind.NullKeyword),
  );
  return present.length === 1 ? presentType(present[0]!) : at;
}

export function ownerOfType(
  type: SourceType | undefined,
  sourceFile: SourceFile,
): Owner | undefined {
  const at = type === undefined || type.kind === 'named' ? undefined : presentType(type);
  const written = at !== undefined && isTypeReferenceNode(at) ? at.typeName : undefined;
  const name = type?.kind === 'named' ? type.name : written;
  return name !== undefined && isIdentifier(name) && !namesATypeParameter(name)
    ? ownerNamed(name.text, sourceFile)
    : undefined;
}

export function membersRead(x: PropertyAccessExpression, reader: Reader): readonly Node[] {
  const owner = ownerOfType(reader.typeOf(x.expression), reader.sourceFile);
  const held = owner === undefined ? [] : memberOf(owner, x.name.text);
  return held.length > 0 ? held : membersNamed(x.name.text, reader.sourceFile);
}

export function memberType(x: Expression, reader: Reader): SourceType | undefined {
  if (x.kind === SyntaxKind.ThisKeyword || x.kind === SyntaxKind.SuperKeyword) {
    const owner = findAncestor(x, isClassLikeDeclaration);
    const own = x.kind === SyntaxKind.ThisKeyword;
    const name = owner === undefined || own ? owner?.name : baseNameOf(owner);
    return name === undefined ? undefined : { kind: 'named', name };
  }
  if (isPropertyAccessExpression(x)) {
    const types = membersRead(x, reader).flatMap((m) => {
      if (isMethodDeclaration(m) || isMethodSignatureDeclaration(m)) return [];
      const { type, initializer } = m as PropertyDeclaration;
      return type ?? (initializer && reader.typeOf(initializer)) ?? [];
    });
    return types.length === 1 ? types[0] : undefined;
  }
  if (!isCallExpression(x) || !isPropertyAccessExpression(x.expression)) return undefined;
  const [member, another] = membersRead(x.expression, reader);
  const method = member === undefined || another !== undefined ? undefined : methodOf(member);
  if (method === undefined) return undefined;
  if (method.type !== undefined && method.type.kind !== SyntaxKind.ThisType) return method.type;
  return returnsThis(method.body) ? reader.typeOf(x.expression.expression) : undefined;
}

const isKind = (n: Node, kind: Kind): n is Running =>
  kind === 'method'
    ? isMethodDeclaration(n)
    : kind === 'get'
      ? isGetAccessorDeclaration(n)
      : isSetAccessorDeclaration(n);

export function constructorsOf(made: Expression): readonly ConstructorDeclaration[] {
  const found = linesMade(made).map(({ levels }) => {
    for (const level of levels) {
      const written = [...level.members].filter(isConstructorDeclaration).filter((c) => c.body);
      if (written.length > 0) return written;
    }
    return [];
  });
  return [...new Set(found.flat())];
}

export const fieldsMade = (made: Expression): readonly PropertyDeclaration[] =>
  linesMade(made).flatMap(({ levels }) =>
    levels.flatMap((level) =>
      [...level.members].filter(
        (m): m is PropertyDeclaration =>
          isPropertyDeclaration(m) && m.initializer !== undefined && !isStatic(m),
      ),
    ),
  );

export const gettersNamed = (name: string, sourceFile: SourceFile): readonly Running[] =>
  [
    ...everyLevel(sourceFile).flatMap((c) => membersOf(c).get(name) ?? []),
    ...literalMembersNamed(name, sourceFile),
  ].filter((m): m is Running => isKind(m, 'get') && m.body !== undefined);

function linesMade(made: Expression): readonly Line[] {
  if (made.kind === SyntaxKind.SuperKeyword)
    return linesThrough(findAncestor(made, isClassLikeDeclaration)!).map(({ above }) => above);
  if (made.kind === SyntaxKind.ThisKeyword) {
    const around = inStaticMember(made) ? findAncestor(made, isClassDeclaration) : undefined;
    return around === undefined ? [] : [around, ...extending(around)].map(lineOf);
  }
  const owner = isIdentifier(made) ? ownerNamed(made.text, made.getSourceFile()) : undefined;
  return owner === undefined ? [] : [lineOf(owner)];
}

interface Reached {
  readonly running: readonly Running[];
  readonly fields: readonly PropertyDeclaration[];
  readonly isCertain: boolean;
}

export function mayReach(receiver: Expression, name: string, kind: Kind, reader: Reader): Reached {
  const isRunning = (m: Node): m is Running => isKind(m, kind) && (m as Running).body !== undefined;
  const isSuper = receiver.kind === SyntaxKind.SuperKeyword;
  const wantsStatic =
    (isSuper || receiver.kind === SyntaxKind.ThisKeyword) && inStaticMember(receiver);
  const passesFields = isSuper && !wantsStatic;
  const isStop = (m: Node): boolean => isRunning(m) || (!passesFields && !isBodyless(m));
  const lines = linesOf(receiver, reader)?.map(({ levels, isWhole }) => {
    const found = nearest(levels, name, wantsStatic, isStop);
    return { found, isKnown: isWhole || found.length > 0 };
  });
  const isKnown = lines?.every((line) => line.isKnown) === true;
  const found = isKnown
    ? lines!.flatMap((line) => line.found)
    : [
        ...everyLevel(reader.sourceFile).flatMap((c) => membersOf(c).get(name) ?? []),
        ...literalMembersNamed(name, reader.sourceFile),
      ];
  const running = [...new Set(found.filter(isRunning))];
  const isOfMixin = running.some((m) => isClassExpression(m.parent));
  const holdsAField = found.some(
    (m) => !isRunning(m) && !isBodyless(m) && !(isKnown && isMadeAMethod(m)),
  );
  return {
    running,
    fields: [...new Set(found.filter(isPropertyDeclaration))],
    isCertain:
      !holdsAField &&
      (isKnown ||
        (lines === undefined && !isOfMixin && !isFieldOfALiteral(name, reader.sourceFile))),
  };
}

export const mayRun = (
  receiver: Expression,
  name: string,
  kind: Kind,
  reader: Reader,
): readonly Running[] => mayReach(receiver, name, kind, reader).running;

function methodOf(m: Node): MethodDeclaration | ReturnType<typeof functionHeldBy> {
  if (isMethodDeclaration(m)) return m;
  const isFixed = isPropertyDeclaration(m) && m.type === undefined && !isStatic(m);
  return isFixed ? functionHeldBy(m) : undefined;
}

const isMadeAMethod = (m: Node): boolean => isPropertyDeclaration(m) && methodOf(m) !== undefined;

const isBodyless = (m: Node): boolean =>
  (isMethodDeclaration(m) || isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m)) &&
  m.body === undefined;

function linesOf(receiver: Expression, reader: Reader): readonly Line[] | undefined {
  const sf = reader.sourceFile;
  const around = findAncestor(receiver, isClassLikeDeclaration);
  if (receiver.kind === SyntaxKind.SuperKeyword) {
    return around === undefined ? undefined : linesThrough(around).map(({ above }) => above);
  }
  if (
    receiver.kind === SyntaxKind.ThisKeyword &&
    around !== undefined &&
    isClassExpression(around)
  ) {
    const applying = linesThrough(around).map(({ cls }) => cls);
    return [...new Set(applying.flatMap((cls) => [cls, ...extending(cls)]))].map(lineOf);
  }
  const type = reader.typeOf(receiver);
  if (type !== undefined && elementType(type) !== undefined) return [];
  const owner = ownerOfType(type, sf);
  return owner !== undefined && isClassDeclaration(owner)
    ? [owner, ...extending(owner)].map(lineOf)
    : undefined;
}
