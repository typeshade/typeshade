import ts from 'typescript';
import type { CollectionState } from '../structs/collection-state.js';
import { addStruct } from '../structs/add-struct.js';
import { knownLiteralClasses, type LiteralClass } from './registry.js';

export const hasLiteralMethod = (node: ts.ObjectLiteralExpression): boolean =>
  node.properties.some(
    (p) =>
      ts.isMethodDeclaration(p) || ts.isGetAccessorDeclaration(p) || ts.isSetAccessorDeclaration(p),
  );

export const literalMethodsOf = (node: ts.ObjectLiteralExpression): ts.MethodDeclaration[] =>
  node.properties.filter(ts.isMethodDeclaration);

const shells = new WeakMap<ts.ObjectLiteralExpression, ts.ClassDeclaration>();

function shellOf(node: ts.ObjectLiteralExpression): ts.ClassDeclaration {
  const found = shells.get(node);
  if (found !== undefined) return found;
  const shell = ts.factory.createClassDeclaration(undefined, undefined, undefined, undefined, []);
  ts.setTextRange(shell, node);
  (shell as { parent: ts.Node }).parent = node.parent;
  shells.set(node, shell);
  return shell;
}

export function collectLiteralStructs(state: CollectionState): void {
  for (const [node, literal] of knownLiteralClasses(state.sourceFile))
    addLiteralStruct(state, node, literal);
}

function addLiteralStruct(
  state: CollectionState,
  node: ts.ObjectLiteralExpression,
  literal: LiteralClass,
): void {
  addStruct(state, {
    name: literal.name,
    node,
    fields: [...literal.fields],
    spelling: 'class',
    before: state.diagnostics.length,
    members: {
      node: shellOf(node),
      methods: literalMethodsOf(node),
      accessors: [],
      ctor: undefined,
      fieldInits: [],
      paramProps: [],
    },
  });
}
