import { isStaticMember as hasStaticModifier } from '../class-names/member-modifiers.js';
import { isCodeSignature } from '../syntax/code-signature.js';
import { declaredNameOf } from '../syntax/declared-name.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import type {
  BindingName,
  ClassDeclaration,
  ClassElement,
  ClassLikeDeclaration,
  Expression,
  ModuleDeclaration,
  Node,
  SourceFile,
  Statement,
  VariableDeclarationList,
  AccessorDeclaration,
} from 'typescript/ast';
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import {
  isBlock,
  isCallExpression,
  isCaseBlock,
  isCatchClause,
  isClassDeclaration,
  isClassElement,
  isClassExpression,
  isClassLikeDeclaration,
  isClassStaticBlockDeclaration,
  isComputedPropertyName,
  isEnumDeclaration,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNonNullExpression,
  isParenthesizedExpression,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSourceFile,
  isSpreadAssignment,
  isTypeLiteralNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
  isGetAccessorDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';

function binds(name: BindingName, wanted: string): boolean {
  if (isIdentifier(name)) return name.text === wanted;
  return name.elements.some((e) => e.name !== undefined && binds(e.name, wanted));
}

function inList(list: VariableDeclarationList, name: string): Node | undefined {
  return list.declarations.find((d) => binds(d.name, name));
}

function inStatements(statements: readonly Statement[], name: string): Node | undefined {
  let signature: Node | undefined;
  for (const st of statements) {
    if (isVariableStatement(st)) {
      const found = inList(st.declarationList, name);
      if (found !== undefined) return found;
    } else if (isFunctionDeclaration(st) && st.name?.text === name) {
      if (st.body !== undefined) return st;
      signature = st;
    } else if (
      (isClassDeclaration(st) || isEnumDeclaration(st) || isModuleDeclaration(st)) &&
      st.name?.text === name
    )
      return st;
  }
  return signature;
}

function hoisted(node: Node, name: string): Node | undefined {
  return node.forEachChild((child) => {
    if (isCodeSignature(child) || isClassLikeDeclaration(child)) return undefined;
    const found =
      isVariableDeclarationList(child) && (child.flags & NodeFlags.BlockScoped) === 0
        ? inList(child, name)
        : undefined;
    return found ?? hoisted(child, name);
  });
}

function declaredIn(scope: Node, name: string): Node | undefined {
  if (isCodeSignature(scope)) {
    const own = isFunctionExpression(scope) && scope.name?.text === name ? scope : undefined;
    return scope.parameters.find((p) => binds(p.name, name)) ?? hoisted(scope, name) ?? own;
  }
  if (isBlock(scope) || isSourceFile(scope) || isModuleBlock(scope))
    return inStatements(scope.statements, name);
  if (isCaseBlock(scope))
    return inStatements(
      scope.clauses.flatMap((c) => [...c.statements]),
      name,
    );
  if (
    (isForStatement(scope) || isForOfStatement(scope) || isForInStatement(scope)) &&
    scope.initializer !== undefined &&
    isVariableDeclarationList(scope.initializer)
  )
    return inList(scope.initializer, name);
  if (isCatchClause(scope)) {
    const caught = scope.variableDeclaration;
    return caught !== undefined && binds(caught.name, name) ? caught : undefined;
  }
  return isClassExpression(scope) && scope.name?.text === name ? scope : undefined;
}

function inOtherBlocks(scope: Node, name: string): Node | undefined {
  const space = scope.parent;
  if (!isModuleBlock(scope) || !isModuleDeclaration(space)) return undefined;
  for (const { name: other, body } of placesIn(scope.getSourceFile()).namespaces) {
    const isSame =
      isIdentifier(other) && isIdentifier(space.name) && other.text === space.name.text;
    const found =
      isSame && body !== undefined && isModuleBlock(body)
        ? inStatements(body.statements, name)
        : undefined;
    if (found !== undefined) return found;
  }
  return undefined;
}

export function declarationNamed(name: string, at: Node): Node | undefined {
  for (let scope = at.parent as Node | undefined; scope !== undefined; scope = scope.parent) {
    const found = declaredIn(scope, name) ?? inOtherBlocks(scope, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

interface Places {
  readonly classes: readonly ClassLikeDeclaration[];
  readonly namespaces: readonly ModuleDeclaration[];
}

const placesOf = new WeakMap<SourceFile, Places>();

function placesIn(sourceFile: SourceFile): Places {
  const known = placesOf.get(sourceFile);
  if (known !== undefined) return known;
  const classes: ClassLikeDeclaration[] = [];
  const namespaces: ModuleDeclaration[] = [];
  const visit = (node: Node): void => {
    if (isClassLikeDeclaration(node)) classes.push(node);
    if (isModuleDeclaration(node)) namespaces.push(node);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  const places = { classes, namespaces };
  placesOf.set(sourceFile, places);
  return places;
}

export function namesNamespace(sourceFile: SourceFile, expression: Expression): boolean {
  if (isPropertyAccessExpression(expression))
    return namesNamespace(sourceFile, expression.expression);
  return (
    isIdentifier(expression) &&
    placesIn(sourceFile).namespaces.some(
      ({ name }) => isIdentifier(name) && name.text === expression.text,
    )
  );
}

export function isNamespace(expression: Expression): boolean {
  if (isPropertyAccessExpression(expression)) return isNamespace(expression.expression);
  const named = isIdentifier(expression)
    ? declarationNamed(expression.text, expression)
    : undefined;
  return named !== undefined && isModuleDeclaration(named);
}

export const namespaceMembersNamed = (sourceFile: SourceFile, name: string): readonly Node[] =>
  placesIn(sourceFile).namespaces.flatMap(({ body }) => {
    const found =
      body !== undefined && isModuleBlock(body) ? inStatements(body.statements, name) : undefined;
    return found === undefined ? [] : [found];
  });

interface Receiver {
  readonly holder: ClassLikeDeclaration;
  readonly isStatic: boolean;
}

export const isAccessor = (node: Node): node is AccessorDeclaration =>
  isGetAccessorDeclaration(node) || isSetAccessorDeclaration(node);

export const isStaticMember = (member: ClassElement): boolean =>
  isClassStaticBlockDeclaration(member) || hasStaticModifier(member);

function thisAt(node: Node): Receiver | undefined {
  for (let at = node; at.parent !== undefined; at = at.parent) {
    if (isClassElement(at) && isClassLikeDeclaration(at.parent))
      return { holder: at.parent, isStatic: isStaticMember(at) };
    if (isFunctionDeclaration(at) || isFunctionExpression(at)) return undefined;
  }
  return undefined;
}

function baseOf(holder: ClassLikeDeclaration): ClassDeclaration | undefined {
  const clause = holder.heritageClauses?.find((c) => c.token === SyntaxKind.ExtendsKeyword);
  const base = clause?.types[0] === undefined ? undefined : heritageTarget(clause.types[0]);
  if (base === undefined || !isIdentifier(base)) return undefined;
  const found = declarationNamed(base.text, holder);
  return found !== undefined && isClassDeclaration(found) ? found : undefined;
}

export function receiverOf(expression: Expression): Receiver | undefined {
  if (expression.kind === SyntaxKind.ThisKeyword) return thisAt(expression);
  if (expression.kind === SyntaxKind.SuperKeyword) {
    const own = thisAt(expression);
    const base = own === undefined ? undefined : baseOf(own.holder);
    return base === undefined ? undefined : { holder: base, isStatic: own!.isStatic };
  }
  if (!isIdentifier(expression)) return undefined;
  const found = declarationNamed(expression.text, expression);
  return found !== undefined && isClassDeclaration(found)
    ? { holder: found, isStatic: true }
    : undefined;
}

const nameOf = (member: ClassElement): string | undefined => {
  const name = declaredNameOf(member);
  return name === undefined || isComputedPropertyName(name) ? undefined : name.text;
};

function membersNamed(receiver: Receiver, name: string): readonly ClassElement[] {
  const seen = new Set<ClassLikeDeclaration>();
  for (
    let holder: ClassLikeDeclaration | undefined = receiver.holder;
    holder !== undefined && !seen.has(holder);
    holder = baseOf(holder)
  ) {
    seen.add(holder);
    const found = holder.members.filter(
      (m) => isStaticMember(m) === receiver.isStatic && nameOf(m) === name,
    );
    if (found.length > 0) return found;
  }
  return [];
}

export type MemberUse = 'read' | 'called' | 'written';

function holdsNoMethod(from: Expression): boolean {
  const named = isIdentifier(from) ? declarationNamed(from.text, from) : undefined;
  return (
    named !== undefined &&
    isParameterDeclaration(named) &&
    named.type !== undefined &&
    isTypeLiteralNode(named.type)
  );
}

function holdsLiteralWith(from: Expression, name: string): boolean {
  const named = isIdentifier(from) ? declarationNamed(from.text, from) : undefined;
  return (
    named !== undefined &&
    isVariableDeclaration(named) &&
    (named.parent.flags & NodeFlags.Const) !== 0 &&
    named.initializer !== undefined &&
    isObjectLiteralExpression(named.initializer) &&
    named.initializer.properties.some(
      (p) => !isSpreadAssignment(p) && isIdentifier(p.name) && p.name.text === name,
    )
  );
}

export function membersOf(
  sourceFile: SourceFile,
  from: Expression,
  name: string,
  use: MemberUse,
): readonly ClassElement[] {
  if (holdsLiteralWith(from, name)) return [];
  const receiver = receiverOf(from);
  const own = receiver === undefined ? [] : membersNamed(receiver, name);
  const isExact = own.length > 0 && receiver?.isStatic === true;
  const all = isExact
    ? own
    : [
        ...own,
        ...placesIn(sourceFile).classes.flatMap((holder) =>
          holder.members.filter((m) => nameOf(m) === name),
        ),
      ];
  if (use === 'written') return all.filter(isAccessor);
  const isValue = use === 'read' && holdsNoMethod(from);
  return all.filter(
    (m) =>
      own.includes(m) ||
      isAccessor(m) ||
      (isPropertyDeclaration(m) && (isStaticMember(m) || use === 'called')) ||
      (isMethodDeclaration(m) && !isValue),
  );
}

export function isCalled(node: Expression): boolean {
  let at: Node = node;
  while (isParenthesizedExpression(at.parent) || isNonNullExpression(at.parent)) at = at.parent;
  return isCallExpression(at.parent) && at.parent.expression === at;
}
