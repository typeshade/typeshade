import { ts } from './api/index.js';
import type { Expr } from '../../core/ir/nodes.js';
import { LoweringScope, writtenName } from './context.js';
import { foldConstComponents } from './loop-bound/const-components.js';
import { intElemOf } from '../../core/passes/opt/expr-utils.js';
import { isConstEvaluableMathFn } from './math-alias.js';
import { eachNamespaceStatement, namespaceMemberName, qualifiedParts } from './namespaces.js';
import { localFunctionOf } from './lower/local-functions/model.js';
import { declarationOf, importsName } from './lower/closures.js';
import { newTargetOf } from './lower/new-target.js';
import { staticThisClass } from './class-names/static-this.js';
import { staticConstName } from './static-const-name.js';

export function writtenConstNames(sourceFile: ts.SourceFile): [string, string][] {
  const out: [string, string][] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    if (ts.isEnumDeclaration(stmt)) {
      for (const member of stmt.members) {
        if (!ts.isIdentifier(member.name)) continue;
        const owner = stmt.name.text;
        out.push([staticConstName(owner, member.name.text), `${owner}.${member.name.text}`]);
      }
      return;
    }
    if (prefix === '' || !isTopLevelConst(stmt)) return;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || localFunctionOf(decl) !== undefined) continue;
      const written = [decl.name.text];
      for (let at: ts.Node | undefined = stmt.parent; at !== undefined; at = at.parent) {
        if (ts.isModuleDeclaration(at) && ts.isIdentifier(at.name)) written.unshift(at.name.text);
      }
      out.push([namespaceMemberName(prefix, decl.name.text), written.join('.')]);
    }
  });
  return out;
}

// Why: Tint refuses a call in a module-scope initializer ("user-declared functions cannot be called at module-scope").
export function declaredCallIn(
  init: ts.Node,
  sourceFile: ts.SourceFile,
): ts.CallExpression | ts.NewExpression | undefined {
  let found: ts.CallExpression | ts.NewExpression | undefined;
  const walk = (n: ts.Node): void => {
    if (found !== undefined) return;
    if (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isClassExpression(n)) return;
    if (ts.isCallExpression(n) && callsDeclared(n.expression)) {
      found = n;
      return;
    }
    if (
      ts.isNewExpression(n) &&
      (n.expression.kind === ts.SyntaxKind.ThisKeyword ||
        newTargetOf(n, sourceFile).kind === 'class')
    ) {
      found = n;
      return;
    }
    ts.forEachChild(n, walk);
  };
  walk(init);
  return found;
}

function callsDeclared(callee: ts.Expression): boolean {
  let root = callee;
  while (ts.isParenthesizedExpression(root)) root = root.expression;
  const dotted = ts.isPropertyAccessExpression(root);
  while (ts.isPropertyAccessExpression(root) || ts.isParenthesizedExpression(root)) {
    root = root.expression;
  }
  if (root.kind === ts.SyntaxKind.ThisKeyword) return dotted && staticThisClass(root) !== undefined;
  if (!ts.isIdentifier(root)) return false;
  const decl = declarationOf(root);
  if (decl === undefined) return !dotted && importsName(root.getSourceFile(), root.text);
  if (dotted) return ts.isClassDeclaration(decl) || ts.isModuleDeclaration(decl);
  return (
    ts.isFunctionDeclaration(decl) ||
    (ts.isVariableDeclaration(decl) && localFunctionOf(decl) !== undefined)
  );
}

export function writtenModuleName(
  decl: ts.VariableDeclaration | ts.PropertyDeclaration,
  sourceFile: ts.SourceFile,
): string {
  const own = ts.isIdentifier(decl.name) ? writtenName(decl.name) : decl.name.getText(sourceFile);
  if (ts.isPropertyDeclaration(decl) && ts.isClassDeclaration(decl.parent)) {
    return [...qualifiedParts(decl.parent), own].join('.');
  }
  const parts = [own];
  for (let at: ts.Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (ts.isModuleDeclaration(at) && ts.isIdentifier(at.name)) parts.unshift(writtenName(at.name));
  }
  return parts.join('.');
}

export function isTopLevelConst(stmt: ts.Statement): stmt is ts.VariableStatement {
  return ts.isVariableStatement(stmt) && (stmt.declarationList.flags & ts.NodeFlags.Const) !== 0;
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
