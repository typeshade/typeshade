import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  NewExpression,
  Node,
  PropertyDeclaration,
  SourceFile,
  Statement,
  VariableDeclaration,
  VariableStatement,
} from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isModuleDeclaration,
  isNewExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { castOf } from '../../core/ir/cast-of.js';
import type { Expr } from '../../core/ir/nodes.js';
import { LoweringScope, writtenName } from './context.js';
import { foldConstComponents } from './loop-bound/const-components.js';
import { intElemOf } from '../../core/passes/opt/expr-utils.js';
import { isConstEvaluableMathFn } from './math-alias.js';
import { foldF64ModuleConst } from './module-const-f64.js';
import { eachNamespaceStatement, namespaceMemberName, qualifiedParts } from './namespaces.js';
import { functionReference } from './function-constants/reference.js';
import { localFunctionOf } from './lower/local-functions/model.js';
import { declarationOf, importsName } from './lower/closures.js';
import { newTargetOf } from './lower/new-target.js';
import { staticThisClass } from './class-names/static-this.js';
import { constantNameOf } from './joined-names/constants.js';

export function writtenConstNames(sourceFile: SourceFile): [string, string][] {
  const out: [string, string][] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    if (isEnumDeclaration(stmt)) {
      for (const member of stmt.members) {
        if (!isIdentifier(member.name)) continue;
        const owner = stmt.name.text;
        out.push([constantNameOf(stmt, member.name.text), `${owner}.${member.name.text}`]);
      }
      return;
    }
    if (prefix === '' || !isTopLevelConst(stmt)) return;
    for (const decl of stmt.declarationList.declarations) {
      if (!isIdentifier(decl.name) || localFunctionOf(decl) !== undefined) continue;
      const written = [decl.name.text];
      for (let at: Node | undefined = stmt.parent; at !== undefined; at = at.parent) {
        if (isModuleDeclaration(at) && isIdentifier(at.name)) written.unshift(at.name.text);
      }
      out.push([namespaceMemberName(prefix, decl.name.text), written.join('.')]);
    }
  });
  return out;
}

// Why: Tint refuses a call in a module-scope initializer ("user-declared functions cannot be called at module-scope").
export function declaredCallIn(
  init: Node,
  sourceFile: SourceFile,
): CallExpression | NewExpression | undefined {
  let found: CallExpression | NewExpression | undefined;
  const walk = (n: Node): void => {
    if (found !== undefined) return;
    if (isArrowFunction(n) || isFunctionExpression(n) || isClassExpression(n)) return;
    if (isCallExpression(n) && callsDeclared(n.expression)) {
      found = n;
      return;
    }
    if (
      isNewExpression(n) &&
      (n.expression.kind === SyntaxKind.ThisKeyword || newTargetOf(n, sourceFile).kind === 'class')
    ) {
      found = n;
      return;
    }
    n.forEachChild(walk);
  };
  walk(init);
  return found;
}

function callsDeclared(callee: Expression): boolean {
  let root = callee;
  while (isParenthesizedExpression(root)) root = root.expression;
  const dotted = isPropertyAccessExpression(root);
  while (isPropertyAccessExpression(root) || isParenthesizedExpression(root)) {
    root = root.expression;
  }
  if (root.kind === SyntaxKind.ThisKeyword) return dotted && staticThisClass(root) !== undefined;
  if (!isIdentifier(root)) return false;
  const decl = declarationOf(root);
  if (decl === undefined) return !dotted && importsName(root.getSourceFile(), root.text);
  if (dotted) return isClassDeclaration(decl) || isModuleDeclaration(decl);
  return (
    isFunctionDeclaration(decl) ||
    (isVariableDeclaration(decl) &&
      (localFunctionOf(decl) !== undefined || functionReference(decl) !== undefined))
  );
}

export function writtenModuleName(
  decl: VariableDeclaration | PropertyDeclaration,
  sourceFile: SourceFile,
): string {
  const own = isIdentifier(decl.name) ? writtenName(decl.name) : decl.name.getText(sourceFile);
  if (isPropertyDeclaration(decl) && isClassDeclaration(decl.parent)) {
    return [...qualifiedParts(decl.parent), own].join('.');
  }
  const parts = [own];
  for (let at: Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (isModuleDeclaration(at) && isIdentifier(at.name)) parts.unshift(writtenName(at.name));
  }
  return parts.join('.');
}

export function isTopLevelConst(stmt: Statement): stmt is VariableStatement {
  return isVariableStatement(stmt) && (stmt.declarationList.flags & NodeFlags.Const) !== 0;
}

export function isFoldableConstExpr(e: Expr, scope: LoweringScope): boolean {
  return isFoldableValueExpr(e, scope, new Map());
}

export function isFoldableValueExpr(
  e: Expr,
  scope: LoweringScope,
  valueExprs: ReadonlyMap<string, Expr>,
): boolean {
  switch (e.op) {
    case 'lit':
    case 'constref':
      return true;
    case 'unop':
      return isFoldableValueExpr(e.a, scope, valueExprs);
    case 'binop':
      if (
        (e.bop === '/' || e.bop === '%') &&
        intElemOf(e.type) !== undefined &&
        foldsToZero(e.b, scope, valueExprs)
      ) {
        return false;
      }
      return (
        isFoldableValueExpr(e.a, scope, valueExprs) && isFoldableValueExpr(e.b, scope, valueExprs)
      );
    case 'construct':
      return e.args.every((a) => isFoldableValueExpr(a, scope, valueExprs));
    case 'call':
      if (castOf(e) === 'f64') return foldF64ModuleConst(e, scope) !== undefined;
      return (
        e.declRef === undefined &&
        isConstEvaluableMathFn(e.fn) &&
        e.args.every((a) => isFoldableValueExpr(a, scope, valueExprs))
      );
    default:
      return false;
  }
}

function foldsToZero(
  e: Expr,
  scope: LoweringScope,
  valueExprs: ReadonlyMap<string, Expr>,
): boolean {
  const parts = foldConstComponents(e, scope, valueExprs);
  return parts !== undefined && parts.some((v) => v === 0);
}
