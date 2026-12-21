import { ts } from '../api/index.js';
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

export const literalAccessorsOf = (node: ts.ObjectLiteralExpression): ts.AccessorDeclaration[] =>
  node.properties.filter(
    (p): p is ts.AccessorDeclaration =>
      ts.isGetAccessorDeclaration(p) || ts.isSetAccessorDeclaration(p),
  );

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
      accessors: literalAccessorsOf(node),
      ctor: undefined,
      fieldInits: [],
      paramProps: [],
    },
  });
}
