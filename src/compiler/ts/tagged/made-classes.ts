import ts from 'typescript';
import type { LoweringScope } from '../context.js';
import { hierarchyOf } from './hierarchy.js';

const namedElsewhere = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

function namesNoValue(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isClassDeclaration(parent)) return parent.name === node;
  if (ts.isExpressionWithTypeArguments(parent))
    return parent.expression === node && ts.isHeritageClause(parent.parent);
  return (
    ts.isBinaryExpression(parent) &&
    parent.right === node &&
    parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword
  );
}

function namesOf(sourceFile: ts.SourceFile): ReadonlySet<string> {
  const known = namedElsewhere.get(sourceFile);
  if (known !== undefined) return known;
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && !namesNoValue(node)) names.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  namedElsewhere.set(sourceFile, names);
  return names;
}

const isExported = (node: ts.ClassDeclaration): boolean =>
  ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true;

export function madeBelow(cls: string, sourceFile: ts.SourceFile, scope: LoweringScope): string[] {
  const structs = scope.classOrigins();
  return hierarchyOf(cls, structs)
    .slice(1)
    .filter((name) => {
      const node = structs.find((s) => s.decl.name === name)?.classNode;
      return (
        node?.name === undefined || isExported(node) || namesOf(sourceFile).has(node.name.text)
      );
    });
}
