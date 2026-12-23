import { SyntaxKind } from 'typescript/ast';
import type { BindingName, Identifier, Node, Statement } from 'typescript/ast';
import {
  canHaveModifiers,
  isBindingElement,
  isCallExpression,
  isClassDeclaration,
  isDecorator,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isOmittedExpression,
  isParameterDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeOperatorNode,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { declaresEntry, stageCallOf } from '../stage-call.js';
import { isHostDeclaration } from '../host-functions/declaration.js';
import { isHostGlobalDeclaration } from '../host-functions/global-declaration.js';
import type { Unit } from './types.js';

const ENTRY_DECORATORS = new Set(['vertex', 'fragment', 'compute']);

export function topStatementOf(node: Node): Statement | undefined {
  let n: Node = node;
  while (n.parent !== undefined && !isSourceFile(n.parent)) n = n.parent;
  return n.parent !== undefined && isSourceFile(n.parent) ? (n as Statement) : undefined;
}

export function isTopLevelDeclaration(decl: Node): boolean {
  if (isVariableDeclaration(decl) || isBindingElement(decl)) {
    const stmt = topStatementOf(decl);
    return stmt !== undefined && isVariableStatement(stmt);
  }
  return decl.parent !== undefined && isSourceFile(decl.parent);
}

export function declaresLocalName(id: Identifier, respelled: ReadonlySet<string>): boolean {
  const { parent } = id;
  if (isClassDeclaration(parent) || isModuleDeclaration(parent))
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

export const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  canHaveModifiers(node) && (node.getModifiers()?.some((m) => m.kind === kind) ?? false);

export function fixedNameOf(stmt: Statement): Unit['fixedName'] {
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
  const declared = hasModifier(stmt, SyntaxKind.DeclareKeyword);
  if (stmt.declarationList.declarations.some(isHostGlobalDeclaration)) return 'host global';
  for (const d of stmt.declarationList.declarations) {
    const t = d.type;
    if (
      t !== undefined &&
      isTypeReferenceNode(t) &&
      isIdentifier(t.typeName) &&
      t.typeName.text === 'override'
    ) {
      return 'override';
    }
    const init = d.initializer;
    if (
      init !== undefined &&
      isCallExpression(init) &&
      isIdentifier(init.expression) &&
      (init.expression.text === 'uniform' || init.expression.text === 'storage')
    ) {
      return 'binding';
    }
    const brand =
      t !== undefined && isTypeOperatorNode(t) && t.operator === SyntaxKind.UniqueKeyword;
    if (declared && t !== undefined && !brand) return 'binding';
  }
  return undefined;
}
