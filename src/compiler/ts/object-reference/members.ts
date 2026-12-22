// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { returnsThis } from '../class-names/method-shape.js';
import { elementType, membersNamed, type Reader } from '../source-types.js';

export type Owner = ts.ClassDeclaration | ts.InterfaceDeclaration;
type Kind = 'method' | 'get' | 'set';

export type Running = ts.MethodDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration;

const OWNERS = new WeakMap<ts.SourceFile, readonly Owner[]>();

function ownersIn(sourceFile: ts.SourceFile): readonly Owner[] {
  const known = OWNERS.get(sourceFile);
  if (known !== undefined) return known;
  const owners: Owner[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n)) owners.push(n);
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  OWNERS.set(sourceFile, owners);
  return owners;
}

function ownerNamed(name: string, sourceFile: ts.SourceFile): Owner | undefined {
  const [owner, another] = ownersIn(sourceFile).filter((c) => c.name?.text === name);
  return another === undefined ? owner : undefined;
}

export function baseNameOf(owner: ts.ClassLikeDeclaration): string | undefined {
  const base = owner.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)
    ?.types[0]?.expression;
  return base !== undefined && ts.isIdentifier(base) ? base.text : undefined;
}

function presentType(type: ts.TypeNode): ts.TypeNode {
  let at = type;
  while (ts.isParenthesizedTypeNode(at)) at = at.type;
  if (!ts.isUnionTypeNode(at)) return at;
  const present = at.types.filter(
    (t) =>
      t.kind !== ts.SyntaxKind.UndefinedKeyword &&
      !(ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword),
  );
  return present.length === 1 ? presentType(present[0]!) : at;
}

export function ownerOfType(
  type: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
): Owner | undefined {
  const at = type === undefined ? undefined : presentType(type);
  return at !== undefined && ts.isTypeReferenceNode(at) && ts.isIdentifier(at.typeName)
    ? ownerNamed(at.typeName.text, sourceFile)
    : undefined;
}

export function memberOf(
  owner: Owner,
  name: string,
  sourceFile: ts.SourceFile,
  seen: readonly Owner[] = [],
): readonly ts.Node[] {
  const named = (n: ts.Node): boolean => {
    const written = (n as ts.NamedDeclaration).name;
    return (
      written !== undefined &&
      (ts.isIdentifier(written) || ts.isPrivateIdentifier(written)) &&
      written.text === name
    );
  };
  const held = [
    ...owner.members,
    ...owner.members.flatMap((m): readonly ts.Node[] =>
      ts.isConstructorDeclaration(m) ? m.parameters.filter((p) => p.modifiers?.length) : [],
    ),
  ].filter(named);
  if (held.length > 0) return held;
  const base = ts.isClassDeclaration(owner) ? baseNameOf(owner) : undefined;
  const above = base === undefined ? undefined : ownerNamed(base, sourceFile);
  return above === undefined || seen.includes(above)
    ? []
    : memberOf(above, name, sourceFile, [...seen, owner]);
}

export function membersRead(x: ts.PropertyAccessExpression, reader: Reader): readonly ts.Node[] {
  const owner = ownerOfType(reader.typeOf(x.expression), reader.sourceFile);
  const held = owner === undefined ? [] : memberOf(owner, x.name.text, reader.sourceFile);
  return held.length > 0 ? held : membersNamed(x.name.text, reader.sourceFile);
}

export function memberType(x: ts.Expression, reader: Reader): ts.TypeNode | undefined {
  if (x.kind === ts.SyntaxKind.ThisKeyword || x.kind === ts.SyntaxKind.SuperKeyword) {
    const owner = ts.findAncestor(x, ts.isClassLike);
    const own = x.kind === ts.SyntaxKind.ThisKeyword;
    const name = owner === undefined || own ? owner?.name?.text : baseNameOf(owner);
    return name === undefined ? undefined : ts.factory.createTypeReferenceNode(name);
  }
  if (ts.isPropertyAccessExpression(x)) {
    const types = membersRead(x, reader).flatMap((m) => {
      if (ts.isMethodDeclaration(m) || ts.isMethodSignature(m)) return [];
      const { type, initializer } = m as ts.PropertyDeclaration;
      return type ?? (initializer && reader.typeOf(initializer)) ?? [];
    });
    return types.length === 1 ? types[0] : undefined;
  }
  if (!ts.isCallExpression(x) || !ts.isPropertyAccessExpression(x.expression)) return undefined;
  const [method, another] = membersRead(x.expression, reader);
  if (method === undefined || another !== undefined || !ts.isMethodDeclaration(method))
    return undefined;
  if (method.type !== undefined && method.type.kind !== ts.SyntaxKind.ThisType) return method.type;
  return returnsThis(method.body) ? reader.typeOf(x.expression.expression) : undefined;
}

const isKind = (n: ts.Node, kind: Kind): n is Running =>
  kind === 'method'
    ? ts.isMethodDeclaration(n)
    : kind === 'get'
      ? ts.isGetAccessorDeclaration(n)
      : ts.isSetAccessorDeclaration(n);

export function constructorsOf(made: ts.Expression): readonly ts.ConstructorDeclaration[] {
  const sf = made.getSourceFile();
  const name =
    made.kind === ts.SyntaxKind.SuperKeyword
      ? baseNameOf(ts.findAncestor(made, ts.isClassLike)!)
      : ts.isIdentifier(made)
        ? made.text
        : undefined;
  let owner = name === undefined ? undefined : ownerNamed(name, sf);
  for (const seen = new Set<Owner>(); owner !== undefined && !seen.has(owner);) {
    seen.add(owner);
    const written = owner.members.filter(ts.isConstructorDeclaration).filter((c) => c.body);
    if (written.length > 0) return written;
    const base = ts.isClassDeclaration(owner) ? baseNameOf(owner) : undefined;
    owner = base === undefined ? undefined : ownerNamed(base, sf);
  }
  return [];
}

function extending(owner: Owner, sourceFile: ts.SourceFile): readonly Owner[] {
  const found = new Set<Owner>([owner]);
  for (let size = 0; size !== found.size;) {
    size = found.size;
    for (const c of ownersIn(sourceFile)) {
      const base = ts.isClassDeclaration(c) ? baseNameOf(c) : undefined;
      if (base !== undefined && [...found].some((f) => f.name?.text === base)) found.add(c);
    }
  }
  return [...found].slice(1);
}

export function mayRun(
  receiver: ts.Expression,
  name: string,
  kind: Kind,
  reader: Reader,
): readonly Running[] {
  const sf = reader.sourceFile;
  const type = reader.typeOf(receiver);
  if (type !== undefined && elementType(type) !== undefined) return [];
  const owner = ownerOfType(type, sf);
  const running =
    owner !== undefined && ts.isClassDeclaration(owner)
      ? [
          ...memberOf(owner, name, sf),
          ...(receiver.kind === ts.SyntaxKind.SuperKeyword ? [] : extending(owner, sf)).flatMap(
            (c) => memberOf(c, name, sf).filter((m) => m.parent === c),
          ),
        ]
      : ownersIn(sf).flatMap((c) => memberOf(c, name, sf).filter((m) => m.parent === c));
  return running.filter((m): m is Running => isKind(m, kind));
}
