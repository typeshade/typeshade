import { SyntaxKind } from 'typescript/ast';
import type {
  BindingName,
  Identifier,
  Node,
  Statement,
  VariableDeclaration,
  VariableStatement,
} from 'typescript/ast';
import {
  canHaveModifiers,
  isBindingElement,
  isCallExpression,
  isClassDeclaration,
  isDecorator,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isNamespaceImport,
  isOmittedExpression,
  isParameterDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeOperatorNode,
  isTypeReferenceNode,
  isTypeParameterDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { declaresEntry, stageCallOf } from '../stage-call.js';
import { isHostDeclaration } from '../host-functions/declaration.js';
import { isHostGlobalDeclaration } from '../host-functions/global-declaration.js';
import type { FixedName } from './types.js';

const ENTRY_DECORATORS = new Set(['vertex', 'fragment', 'compute']);

export function topStatementOf(node: Node): Statement | undefined {
  let n: Node = node;
  while (n.parent !== undefined && !isSourceFile(n.parent)) n = n.parent;
  return n.parent !== undefined && isSourceFile(n.parent) ? (n as Statement) : undefined;
}

export function isTopLevelDeclaration(decl: Node): boolean {
  let held = decl;
  while (isBindingElement(held)) held = held.parent.parent;
  const stmt = isVariableDeclaration(held) ? held.parent.parent : held;
  return stmt.parent !== undefined && isSourceFile(stmt.parent);
}

export function declaresLocalName(id: Identifier, respelled: ReadonlySet<string>): boolean {
  const { parent } = id;
  if (
    isClassDeclaration(parent) ||
    isModuleDeclaration(parent) ||
    isFunctionExpression(parent) ||
    isTypeParameterDeclaration(parent)
  )
    return parent.name === id && respelled.has(id.text);
  return (
    (isVariableDeclaration(parent) ||
      isParameterDeclaration(parent) ||
      isBindingElement(parent) ||
      isFunctionDeclaration(parent)) &&
    parent.name === id
  );
}

export function declaredNames(stmt: Statement): Identifier[] {
  if (
    (isFunctionDeclaration(stmt) ||
      isClassDeclaration(stmt) ||
      isInterfaceDeclaration(stmt) ||
      isTypeAliasDeclaration(stmt) ||
      isEnumDeclaration(stmt) ||
      isModuleDeclaration(stmt)) &&
    stmt.name !== undefined &&
    isIdentifier(stmt.name)
  ) {
    return [stmt.name];
  }
  if (isVariableStatement(stmt)) {
    const out: Identifier[] = [];
    const visit = (name: BindingName): void => {
      if (isIdentifier(name)) out.push(name);
      else {
        for (const e of name.elements) {
          if (!isOmittedExpression(e) && e.name !== undefined) visit(e.name);
        }
      }
    };
    for (const d of stmt.declarationList.declarations) visit(d.name);
    return out;
  }
  return [];
}

export function importBindings(statement: Statement): readonly Identifier[] {
  if (!isImportDeclaration(statement)) return [];
  const clause = statement.importClause;
  if (clause === undefined) return [];
  const bound = clause.name === undefined ? [] : [clause.name];
  const named = clause.namedBindings;
  if (named === undefined) return bound;
  if (isNamespaceImport(named)) return [...bound, named.name];
  return [...bound, ...named.elements.map((e) => e.name)];
}

export const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  canHaveModifiers(node) && (node.getModifiers()?.some((m) => m.kind === kind) ?? false);

export function fixedNameOf(stmt: Statement, name: Identifier): FixedName | undefined {
  if (isFunctionDeclaration(stmt)) {
    if (isHostDeclaration(stmt)) return 'host function';
    // Why: a decorator on a function declaration is not TypeScript's grammar, so the parser
    // leaves it among the modifiers rather than where `getDecorators` looks.
    for (const m of stmt.modifiers ?? []) {
      if (!isDecorator(m)) continue;
      const e = isCallExpression(m.expression) ? m.expression.expression : m.expression;
      if (isIdentifier(e) && ENTRY_DECORATORS.has(e.text)) return 'entry point';
    }
    return undefined;
  }
  if (!isVariableStatement(stmt)) return undefined;
  const stage = stageCallOf(stmt);
  if (stage !== undefined) return declaresEntry(stage.callee) ? 'entry point' : undefined;
  const declaration = declarationHolding(name);
  if (isHostGlobalDeclaration(declaration)) return 'host global';
  if (isOverrideDeclaration(declaration)) return 'override';
  return isBindingDeclaration(stmt, declaration) ? 'binding' : undefined;
}

function declarationHolding(name: Identifier): VariableDeclaration {
  let node: Node = name;
  while (!isVariableDeclaration(node)) node = node.parent;
  return node;
}

export function isHostName(stmt: Statement, name: Identifier): boolean {
  const fixed = fixedNameOf(stmt, name);
  return fixed === 'host function' || fixed === 'host global';
}

function isOverrideDeclaration({ type }: VariableDeclaration): boolean {
  return (
    type !== undefined &&
    isTypeReferenceNode(type) &&
    isIdentifier(type.typeName) &&
    type.typeName.text === 'override'
  );
}

function isBindingDeclaration(stmt: VariableStatement, d: VariableDeclaration): boolean {
  const { type, initializer } = d;
  if (isOverrideDeclaration(d) || isHostGlobalDeclaration(d)) return false;
  if (
    initializer !== undefined &&
    isCallExpression(initializer) &&
    isIdentifier(initializer.expression) &&
    (initializer.expression.text === 'uniform' || initializer.expression.text === 'storage')
  ) {
    return true;
  }
  const brand =
    type !== undefined && isTypeOperatorNode(type) && type.operator === SyntaxKind.UniqueKeyword;
  return type !== undefined && !brand && hasModifier(stmt, SyntaxKind.DeclareKeyword);
}

export function declaresBinding(stmt: Statement): boolean {
  return (
    isVariableStatement(stmt) &&
    stageCallOf(stmt) === undefined &&
    stmt.declarationList.declarations.some((d) => isBindingDeclaration(stmt, d))
  );
}
