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
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSourceFile,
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

export function declarationNamed(name: string, at: Node): Node | undefined {
  for (let scope = at.parent as Node | undefined; scope !== undefined; scope = scope.parent) {
    const found = declaredIn(scope, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function namespacesIn(statements: readonly Statement[]): readonly ModuleDeclaration[] {
  return statements.filter(isModuleDeclaration).flatMap((space) => {
    const { body } = space;
    if (body === undefined) return [space];
    if (isModuleDeclaration(body)) return [space, ...namespacesIn([body])];
    return isModuleBlock(body) ? [space, ...namespacesIn(body.statements)] : [space];
  });
}

export function namesNamespace(sourceFile: SourceFile, expression: Expression): boolean {
  if (isPropertyAccessExpression(expression))
    return namesNamespace(sourceFile, expression.expression);
  return (
    isIdentifier(expression) &&
    namespacesIn(sourceFile.statements).some(
      ({ name }) => isIdentifier(name) && name.text === expression.text,
    )
  );
}

export const namespaceMembersNamed = (sourceFile: SourceFile, name: string): readonly Node[] =>
  namespacesIn(sourceFile.statements).flatMap(({ body }) => {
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

export function membersNamed(receiver: Receiver, name: string): readonly ClassElement[] {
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

export function anyMembersNamed(
  sourceFile: SourceFile,
  name: string,
  called: boolean,
): readonly ClassElement[] {
  return sourceFile.statements
    .filter(isClassDeclaration)
    .flatMap((holder) =>
      holder.members.filter(
        (m) =>
          nameOf(m) === name &&
          (isAccessor(m) ||
            (isPropertyDeclaration(m) && isStaticMember(m)) ||
            (called && (isMethodDeclaration(m) || isPropertyDeclaration(m)))),
      ),
    );
}

export function isCalled(node: Expression): boolean {
  let at: Node = node;
  while (isParenthesizedExpression(at.parent) || isNonNullExpression(at.parent)) at = at.parent;
  return isCallExpression(at.parent) && at.parent.expression === at;
}
