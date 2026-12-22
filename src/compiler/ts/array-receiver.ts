import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  ClassLikeDeclaration,
  Expression,
  InterfaceDeclaration,
  Node,
  PropertyAccessExpression,
  PropertyDeclaration,
  SourceFile,
  TypeAliasDeclaration,
  TypeLiteralNode,
  TypeNode,
} from 'typescript/ast';
import {
  findAncestor,
  isArrayLiteralExpression,
  isBindingElement,
  isCallExpression,
  isClassLikeDeclaration,
  isEnumDeclaration,
  isForOfStatement,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isNewExpression,
  isParameterDeclaration,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isArrayConstructorExpression } from './lower/array-constructor/form.js';
import { fileFunction } from './object-reference/functions.js';
import { bare } from './object-reference/places.js';
import { Reader } from './source-types.js';
import { elementType } from './source-types/element-type.js';
import { membersNamed } from './source-types/members.js';
import { heritageTarget } from './syntax/heritage-target.js';

type Verdict = boolean | undefined;

const ARRAY_RESULTS = new Set(['slice', 'map']);

export function callsArrayMethod(callee: PropertyAccessExpression, reader: Reader): boolean {
  const owns = receiverOwns(callee.name.text, callee.expression, reader, new Set());
  return owns === undefined
    ? membersNamed(callee.name.text, reader.sourceFile).length === 0
    : !owns;
}

function receiverOwns(
  member: string,
  receiver: Expression,
  reader: Reader,
  seen: Set<Node>,
): Verdict {
  const x = bare(receiver);
  if (seen.has(x)) return undefined;
  seen.add(x);
  if (x.kind === SyntaxKind.ThisKeyword) {
    const owner = findAncestor(x, (n) => isClassLikeDeclaration(n));
    return owner === undefined ? undefined : declaresMember(owner, member, reader, new Set());
  }
  if (isArrayLiteralExpression(x) || isArrayConstructorExpression(x)) return false;
  if (isNewExpression(x))
    return isIdentifier(x.expression)
      ? namedOwns(x.expression.text, member, reader, new Set())
      : undefined;
  if (isCallExpression(x)) return callOwns(x, member, reader, seen);
  if (isPropertyAccessExpression(x)) return fieldOwns(x.name.text, member, reader);
  if (!isIdentifier(x)) return undefined;
  const d = reader.declOf(x.text, x);
  if (d === undefined || isBindingElement(d)) return undefined;
  if (d.type !== undefined) return typeOwns(d.type, member, reader, new Set());
  if (!isVariableDeclaration(d) || isForOfStatement(d.parent.parent)) return undefined;
  return d.initializer === undefined
    ? undefined
    : receiverOwns(member, d.initializer, reader, seen);
}

function callOwns(x: CallExpression, member: string, reader: Reader, seen: Set<Node>): Verdict {
  const f = fileFunction(x);
  if (f !== undefined)
    return f.type === undefined ? undefined : typeOwns(f.type, member, reader, new Set());
  const callee = x.expression;
  if (!isPropertyAccessExpression(callee) || !ARRAY_RESULTS.has(callee.name.text)) return undefined;
  const array = receiverOwns(callee.name.text, callee.expression, reader, seen) === false;
  return array ? false : undefined;
}

function fieldOwns(field: string, member: string, reader: Reader): Verdict {
  const verdicts = membersNamed(field, reader.sourceFile).map((m): Verdict => {
    if (isMethodDeclaration(m) || isMethodSignatureDeclaration(m)) return undefined;
    const type = (m as PropertyDeclaration).type;
    return type === undefined ? undefined : typeOwns(type, member, reader, new Set());
  });
  if (verdicts.length === 0 || verdicts.includes(undefined)) return undefined;
  return verdicts.every((v) => v === verdicts[0]) ? verdicts[0] : undefined;
}

type Named = ClassLikeDeclaration | InterfaceDeclaration | TypeAliasDeclaration;

function typeOwns(type: TypeNode, member: string, reader: Reader, seen: Set<Node>): Verdict {
  if (elementType(type) !== undefined) return false;
  let at = type;
  while (isParenthesizedTypeNode(at)) at = at.type;
  if (isTypeLiteralNode(at)) return declaresMember(at, member, reader, seen);
  if (!isTypeReferenceNode(at) || !isIdentifier(at.typeName)) return undefined;
  return namedOwns(at.typeName.text, member, reader, seen);
}

function namedOwns(name: string, member: string, reader: Reader, seen: Set<Node>): Verdict {
  const { declarations, other } = declarationsNamed(name, reader.sourceFile);
  if (other || imports(name, reader.sourceFile)) return undefined;
  if (declarations.length === 0) return false;
  const verdicts = declarations.map((d): Verdict => {
    if (!isTypeAliasDeclaration(d)) return declaresMember(d, member, reader, seen);
    if (seen.has(d)) return undefined;
    seen.add(d);
    return typeOwns(d.type, member, reader, seen);
  });
  if (verdicts.includes(true)) return true;
  return verdicts.includes(undefined) ? undefined : false;
}

function declarationsNamed(
  name: string,
  sourceFile: SourceFile,
): { readonly declarations: readonly Named[]; readonly other: boolean } {
  const declarations: Named[] = [];
  let other = false;
  const visit = (n: Node): void => {
    if (
      (isClassLikeDeclaration(n) || isInterfaceDeclaration(n) || isTypeAliasDeclaration(n)) &&
      n.name?.text === name
    )
      declarations.push(n);
    else if (
      (isTypeParameterDeclaration(n) ||
        isEnumDeclaration(n) ||
        (isVariableDeclaration(n) && isIdentifier(n.name))) &&
      n.name.getText(sourceFile) === name
    )
      other = true;
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return { declarations, other };
}

function declaresMember(
  owner: ClassLikeDeclaration | InterfaceDeclaration | TypeLiteralNode,
  member: string,
  reader: Reader,
  seen: Set<Node>,
): Verdict {
  if (seen.has(owner)) return undefined;
  seen.add(owner);
  const own = (m: Node): boolean =>
    m.parent === owner || (isParameterDeclaration(m) && m.parent.parent === owner);
  if (membersNamed(member, reader.sourceFile).some(own)) return true;
  if (isTypeLiteralNode(owner)) return false;
  let verdict: Verdict = false;
  for (const clause of owner.heritageClauses ?? []) {
    for (const base of clause.types) {
      const target = heritageTarget(base);
      const inherited = isIdentifier(target)
        ? namedOwns(target.text, member, reader, seen)
        : undefined;
      if (inherited === true) return true;
      if (inherited === undefined) verdict = undefined;
    }
  }
  return verdict;
}

function imports(name: string, sourceFile: SourceFile): boolean {
  return sourceFile.statements.some(
    (st) =>
      isImportDeclaration(st) &&
      new RegExp(`\\b${name}\\b`).test(st.importClause?.getText(sourceFile) ?? ''),
  );
}
