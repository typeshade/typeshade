import ts from 'typescript';
import { isArrayConstructorExpression } from './lower/array-constructor/form.js';
import { bare } from './object-reference/places.js';
import { fileFunction } from './object-reference/file-function.js';
import { Reader, elementType, membersNamed } from './source-types.js';

type Verdict = boolean | undefined;

const ARRAY_RESULTS = new Set(['slice', 'map']);

export function callsArrayMethod(callee: ts.PropertyAccessExpression, reader: Reader): boolean {
  const owns = receiverOwns(callee.name.text, callee.expression, reader, new Set());
  return owns === undefined
    ? membersNamed(callee.name.text, reader.sourceFile).length === 0
    : !owns;
}

function receiverOwns(
  member: string,
  receiver: ts.Expression,
  reader: Reader,
  seen: Set<ts.Node>,
): Verdict {
  const x = bare(receiver);
  if (seen.has(x)) return undefined;
  seen.add(x);
  if (x.kind === ts.SyntaxKind.ThisKeyword) {
    const owner = ts.findAncestor(x, (n) => ts.isClassLike(n));
    return owner === undefined ? undefined : declaresMember(owner, member, reader, new Set());
  }
  if (ts.isArrayLiteralExpression(x) || isArrayConstructorExpression(x)) return false;
  if (ts.isNewExpression(x))
    return ts.isIdentifier(x.expression)
      ? typeOwns(ts.factory.createTypeReferenceNode(x.expression.text), member, reader, new Set())
      : undefined;
  if (ts.isCallExpression(x)) return callOwns(x, member, reader, seen);
  if (ts.isPropertyAccessExpression(x)) return fieldOwns(x.name.text, member, reader);
  if (!ts.isIdentifier(x)) return undefined;
  const d = reader.declOf(x.text, x);
  if (d === undefined || ts.isBindingElement(d)) return undefined;
  if (d.type !== undefined) return typeOwns(d.type, member, reader, new Set());
  if (!ts.isVariableDeclaration(d) || ts.isForOfStatement(d.parent.parent)) return undefined;
  return d.initializer === undefined
    ? undefined
    : receiverOwns(member, d.initializer, reader, seen);
}

function callOwns(
  x: ts.CallExpression,
  member: string,
  reader: Reader,
  seen: Set<ts.Node>,
): Verdict {
  const f = fileFunction(x, reader.sourceFile);
  if (f !== undefined)
    return f.type === undefined ? undefined : typeOwns(f.type, member, reader, new Set());
  const callee = x.expression;
  if (!ts.isPropertyAccessExpression(callee) || !ARRAY_RESULTS.has(callee.name.text))
    return undefined;
  const array = receiverOwns(callee.name.text, callee.expression, reader, seen) === false;
  return array ? false : undefined;
}

function fieldOwns(field: string, member: string, reader: Reader): Verdict {
  const verdicts = membersNamed(field, reader.sourceFile).map((m): Verdict => {
    if (ts.isMethodDeclaration(m) || ts.isMethodSignature(m)) return undefined;
    const type = (m as ts.PropertyDeclaration).type;
    return type === undefined ? undefined : typeOwns(type, member, reader, new Set());
  });
  if (verdicts.length === 0 || verdicts.includes(undefined)) return undefined;
  return verdicts.every((v) => v === verdicts[0]) ? verdicts[0] : undefined;
}

type Named = ts.ClassLikeDeclaration | ts.InterfaceDeclaration | ts.TypeAliasDeclaration;

function typeOwns(type: ts.TypeNode, member: string, reader: Reader, seen: Set<ts.Node>): Verdict {
  if (elementType(type) !== undefined) return false;
  let at = type;
  while (ts.isParenthesizedTypeNode(at)) at = at.type;
  if (ts.isTypeLiteralNode(at)) return declaresMember(at, member, reader, seen);
  if (!ts.isTypeReferenceNode(at) || !ts.isIdentifier(at.typeName)) return undefined;
  const name = at.typeName.text;
  const { declarations, other } = declarationsNamed(name, reader.sourceFile);
  if (other || imports(name, reader.sourceFile)) return undefined;
  if (declarations.length === 0) return false;
  const verdicts = declarations.map((d): Verdict => {
    if (!ts.isTypeAliasDeclaration(d)) return declaresMember(d, member, reader, seen);
    if (seen.has(d)) return undefined;
    seen.add(d);
    return typeOwns(d.type, member, reader, seen);
  });
  if (verdicts.includes(true)) return true;
  return verdicts.includes(undefined) ? undefined : false;
}

function declarationsNamed(
  name: string,
  sourceFile: ts.SourceFile,
): { readonly declarations: readonly Named[]; readonly other: boolean } {
  const declarations: Named[] = [];
  let other = false;
  const visit = (n: ts.Node): void => {
    if (
      (ts.isClassLike(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) &&
      n.name?.text === name
    )
      declarations.push(n);
    else if (
      (ts.isTypeParameterDeclaration(n) ||
        ts.isEnumDeclaration(n) ||
        (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name))) &&
      n.name.getText(sourceFile) === name
    )
      other = true;
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  return { declarations, other };
}

function declaresMember(
  owner: ts.ClassLikeDeclaration | ts.InterfaceDeclaration | ts.TypeLiteralNode,
  member: string,
  reader: Reader,
  seen: Set<ts.Node>,
): Verdict {
  if (seen.has(owner)) return undefined;
  seen.add(owner);
  const own = (m: ts.Node): boolean =>
    m.parent === owner || (ts.isParameter(m) && m.parent.parent === owner);
  if (membersNamed(member, reader.sourceFile).some(own)) return true;
  if (ts.isTypeLiteralNode(owner)) return false;
  let verdict: Verdict = false;
  for (const clause of owner.heritageClauses ?? []) {
    for (const base of clause.types) {
      const inherited = ts.isIdentifier(base.expression)
        ? typeOwns(ts.factory.createTypeReferenceNode(base.expression.text), member, reader, seen)
        : undefined;
      if (inherited === true) return true;
      if (inherited === undefined) verdict = undefined;
    }
  }
  return verdict;
}

function imports(name: string, sourceFile: ts.SourceFile): boolean {
  return sourceFile.statements.some(
    (st) =>
      ts.isImportDeclaration(st) &&
      new RegExp(`\\b${name}\\b`).test(st.importClause?.getText(sourceFile) ?? ''),
  );
}
