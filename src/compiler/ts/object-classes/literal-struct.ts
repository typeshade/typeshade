import type {
  AccessorDeclaration,
  ClassDeclaration,
  MethodDeclaration,
  Node,
  ObjectLiteralExpression,
} from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isMethodDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { createClassDeclaration } from 'typescript/ast/factory';
import { withSourceRange } from '../synthesized-range.js';
import type { CollectionState } from '../structs/collection-state.js';
import { addStruct } from '../structs/add-struct.js';
import { knownLiteralClasses, type LiteralClass } from './registry.js';

export const hasLiteralMethod = (node: ObjectLiteralExpression): boolean =>
  node.properties.some(
    (p) => isMethodDeclaration(p) || isGetAccessorDeclaration(p) || isSetAccessorDeclaration(p),
  );

export const literalMethodsOf = (node: ObjectLiteralExpression): MethodDeclaration[] =>
  node.properties.filter(isMethodDeclaration);

export const literalAccessorsOf = (node: ObjectLiteralExpression): AccessorDeclaration[] =>
  node.properties.filter(
    (p): p is AccessorDeclaration => isGetAccessorDeclaration(p) || isSetAccessorDeclaration(p),
  );

const shells = new WeakMap<ObjectLiteralExpression, ClassDeclaration>();

function shellOf(node: ObjectLiteralExpression): ClassDeclaration {
  const found = shells.get(node);
  if (found !== undefined) return found;
  const shell = createClassDeclaration(undefined, undefined, undefined, undefined, []);
  withSourceRange(shell, node);
  (shell as { parent: Node }).parent = node.parent;
  shells.set(node, shell);
  return shell;
}

export function collectLiteralStructs(state: CollectionState): void {
  for (const [node, literal] of knownLiteralClasses(state.sourceFile))
    addLiteralStruct(state, node, literal);
}

function addLiteralStruct(
  state: CollectionState,
  node: ObjectLiteralExpression,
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
