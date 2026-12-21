import ts from 'typescript';
import { isArrayConstructorExpression } from './lower/array-constructor/form.js';
import { bare } from './object-reference/places.js';
import { Reader, elementType, membersNamed } from './source-types.js';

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
): boolean | undefined {
  const x = bare(receiver);
  if (seen.has(x)) return undefined;
  seen.add(x);
  if (x.kind === ts.SyntaxKind.ThisKeyword) {
    const owner = ts.findAncestor(x, (n) => ts.isClassLike(n));
    return owner === undefined ? undefined : declaresMember(owner, member, reader, new Set());
  }
  if (arrayValued(x, reader, seen)) return false;
  const type = reader.typeOf(x);
  return type === undefined ? undefined : typeOwns(type, member, reader, new Set());
}

function arrayValued(x: ts.Expression, reader: Reader, seen: Set<ts.Node>): boolean {
  if (ts.isArrayLiteralExpression(x) || isArrayConstructorExpression(x)) return true;
  if (
    ts.isCallExpression(x) &&
    ts.isPropertyAccessExpression(x.expression) &&
    x.expression.name.text === 'slice'
  )
    return receiverOwns('slice', x.expression.expression, reader, seen) === false;
  if (!ts.isIdentifier(x)) return false;
  const d = reader.declOf(x.text, x);
  if (d === undefined || !ts.isVariableDeclaration(d) || d.type !== undefined) return false;
  return d.initializer !== undefined && arrayValued(bare(d.initializer), reader, seen);
}

function typeOwns(
  type: ts.TypeNode,
  member: string,
  reader: Reader,
  seen: Set<ts.Node>,
): boolean | undefined {
  if (elementType(type) !== undefined) return false;
  let at = type;
  while (ts.isParenthesizedTypeNode(at)) at = at.type;
  if (ts.isTypeLiteralNode(at)) return declaresMember(at, member, reader, seen);
  if (!ts.isTypeReferenceNode(at) || !ts.isIdentifier(at.typeName)) return undefined;
  const name = at.typeName.text;
  const declarations = reader.sourceFile.statements.filter(
    (st): st is ts.ClassDeclaration | ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
      (ts.isClassDeclaration(st) ||
        ts.isInterfaceDeclaration(st) ||
        ts.isTypeAliasDeclaration(st)) &&
      st.name?.text === name,
  );
  if (declarations.length === 0) return imports(name, reader.sourceFile) ? undefined : false;
  const verdicts = declarations.map((d) =>
    ts.isTypeAliasDeclaration(d)
      ? seen.has(d)
        ? undefined
        : (seen.add(d), typeOwns(d.type, member, reader, seen))
      : declaresMember(d, member, reader, seen),
  );
  if (verdicts.includes(true)) return true;
  return verdicts.includes(undefined) ? undefined : false;
}

function declaresMember(
  owner: ts.ClassLikeDeclaration | ts.InterfaceDeclaration | ts.TypeLiteralNode,
  member: string,
  reader: Reader,
  seen: Set<ts.Node>,
): boolean | undefined {
  if (seen.has(owner)) return undefined;
  seen.add(owner);
  const own = (m: ts.Node): boolean =>
    m.parent === owner || (ts.isParameter(m) && m.parent.parent === owner);
  if (membersNamed(member, reader.sourceFile).some(own)) return true;
  if (ts.isTypeLiteralNode(owner)) return false;
  let verdict: boolean | undefined = false;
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
