// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  ClassLikeDeclaration,
  ConstructorDeclaration,
  Expression,
  GetAccessorDeclaration,
  Identifier,
  InterfaceDeclaration,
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
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isLiteralTypeNode,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isParameterDeclaration,
  isParenthesizedTypeNode,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isSetAccessorDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { mixinBodiesIn, mixinsOver } from './applied-mixins.js';
import { returnsThis } from '../class-names/method-shape.js';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';
import type { Reader } from '../source-types.js';
import { elementType, type SourceType } from '../source-types/element-type.js';
import { membersNamed } from '../source-types/members.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { declaredNameOf } from '../syntax/declared-name.js';

export type Owner = ClassDeclaration | InterfaceDeclaration;
type Kind = 'method' | 'get' | 'set';

export type Running = MethodDeclaration | GetAccessorDeclaration | SetAccessorDeclaration;

const OWNERS = fileRunTable<readonly Owner[]>();

function ownersIn(sourceFile: SourceFile): readonly Owner[] {
  const known = OWNERS.get(sourceFile);
  if (known !== undefined) return known;
  const owners: Owner[] = [];
  const visit = (n: Node): void => {
    if (isClassDeclaration(n) || isInterfaceDeclaration(n)) owners.push(n);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  OWNERS.set(sourceFile, owners);
  return owners;
}

function ownerNamed(name: string, sourceFile: SourceFile): Owner | undefined {
  const [owner, another] = ownersIn(sourceFile).filter((c) => c.name?.text === name);
  return another === undefined ? owner : undefined;
}

export function baseNameOf(owner: ClassLikeDeclaration): Identifier | undefined {
  const [above] =
    owner.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types ?? [];
  const base = above === undefined ? undefined : heritageTarget(above);
  return base !== undefined && isIdentifier(base) ? base : undefined;
}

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
  if (type?.kind === 'named') return ownerNamed(type.name.text, sourceFile);
  const at = type === undefined ? undefined : presentType(type);
  return at !== undefined && isTypeReferenceNode(at) && isIdentifier(at.typeName)
    ? ownerNamed(at.typeName.text, sourceFile)
    : undefined;
}

const MEMBERS = nodeRunTable<
  ClassLikeDeclaration | InterfaceDeclaration,
  ReadonlyMap<string, readonly Node[]>
>();

function membersOf(
  owner: ClassLikeDeclaration | InterfaceDeclaration,
): ReadonlyMap<string, readonly Node[]> {
  const known = MEMBERS.get(owner);
  if (known !== undefined) return known;
  const members = new Map<string, Node[]>();
  const add = (n: Node): void => {
    const name = isParameterDeclaration(n) ? n.name : declaredNameOf(n);
    if (name === undefined || !(isIdentifier(name) || isPrivateIdentifier(name))) return;
    const same = members.get(name.text);
    if (same === undefined) members.set(name.text, [n]);
    else same.push(n);
  };
  owner.members.forEach(add);
  for (const m of owner.members)
    if (isConstructorDeclaration(m)) m.parameters.filter((p) => p.modifiers?.length).forEach(add);
  MEMBERS.set(owner, members);
  return members;
}

export function memberOf(
  owner: Owner,
  name: string,
  sourceFile: SourceFile,
  seen: readonly Owner[] = [],
): readonly Node[] {
  const held = membersOf(owner).get(name) ?? [];
  if (held.length > 0) return held;
  return isClassDeclaration(owner) ? memberAbove(owner, name, sourceFile, seen) : [];
}

function memberAbove(
  owner: ClassDeclaration,
  name: string,
  sourceFile: SourceFile,
  seen: readonly Owner[] = [],
): readonly Node[] {
  const { bodies } = mixinsOver(owner);
  const mixed = bodies.map((b) => membersOf(b).get(name) ?? []).find((held) => held.length > 0);
  if (mixed !== undefined) return mixed;
  const base = baseTextOf(owner);
  const above = base === undefined ? undefined : ownerNamed(base, sourceFile);
  return above === undefined || seen.includes(above)
    ? []
    : memberOf(above, name, sourceFile, [...seen, owner]);
}

const baseTextOf = (owner: ClassDeclaration): string | undefined =>
  baseNameOf(owner)?.text ?? mixinsOver(owner).bases[0];

export function membersRead(x: PropertyAccessExpression, reader: Reader): readonly Node[] {
  const owner = ownerOfType(reader.typeOf(x.expression), reader.sourceFile);
  const held = owner === undefined ? [] : memberOf(owner, x.name.text, reader.sourceFile);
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
  const [method, another] = membersRead(x.expression, reader);
  if (method === undefined || another !== undefined || !isMethodDeclaration(method))
    return undefined;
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
  const sf = made.getSourceFile();
  const name =
    made.kind === SyntaxKind.SuperKeyword
      ? baseNameOf(findAncestor(made, isClassLikeDeclaration)!)?.text
      : isIdentifier(made)
        ? made.text
        : undefined;
  let owner = name === undefined ? undefined : ownerNamed(name, sf);
  for (const seen = new Set<Owner>(); owner !== undefined && !seen.has(owner);) {
    seen.add(owner);
    const written = owner.members.filter(isConstructorDeclaration).filter((c) => c.body);
    if (written.length > 0) return written;
    const base = isClassDeclaration(owner) ? baseNameOf(owner) : undefined;
    owner = base === undefined ? undefined : ownerNamed(base.text, sf);
  }
  return [];
}

function extending(owner: Owner, sourceFile: SourceFile): readonly Owner[] {
  const found = new Set<Owner>([owner]);
  for (let size = 0; size !== found.size;) {
    size = found.size;
    for (const c of ownersIn(sourceFile)) {
      const base = isClassDeclaration(c) ? baseTextOf(c) : undefined;
      if (base !== undefined && [...found].some((f) => f.name?.text === base)) found.add(c);
    }
  }
  return [...found].slice(1);
}

const declaredBy = (owner: Owner, name: string): readonly Node[] =>
  [owner, ...(isClassDeclaration(owner) ? mixinsOver(owner).bodies : [])].flatMap(
    (c) => membersOf(c).get(name) ?? [],
  );

function runningAnywhere(name: string, sourceFile: SourceFile): readonly Node[] {
  return [...ownersIn(sourceFile), ...mixinBodiesIn(sourceFile)].flatMap(
    (c) => membersOf(c).get(name) ?? [],
  );
}

function runningAbove(receiver: Expression, name: string, sf: SourceFile): readonly Node[] {
  const owner = findAncestor(receiver, isClassLikeDeclaration);
  return owner !== undefined && isClassDeclaration(owner)
    ? memberAbove(owner, name, sf)
    : runningAnywhere(name, sf);
}

export function mayRun(
  receiver: Expression,
  name: string,
  kind: Kind,
  reader: Reader,
): readonly Running[] {
  const sf = reader.sourceFile;
  const isRunning = (m: Node): m is Running => isKind(m, kind);
  if (receiver.kind === SyntaxKind.SuperKeyword) {
    return runningAbove(receiver, name, sf).filter(isRunning);
  }
  const type = reader.typeOf(receiver);
  if (type !== undefined && elementType(type) !== undefined) return [];
  const owner = ownerOfType(type, sf);
  const running =
    owner !== undefined && isClassDeclaration(owner)
      ? [...memberOf(owner, name, sf), ...extending(owner, sf).flatMap((c) => declaredBy(c, name))]
      : runningAnywhere(name, sf);
  return running.filter(isRunning);
}
