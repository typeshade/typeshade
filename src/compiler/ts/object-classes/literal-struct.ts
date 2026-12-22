import type {
  AccessorDeclaration,
  MethodDeclaration,
  ObjectLiteralExpression,
} from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isMethodDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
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
      node,
      methods: literalMethodsOf(node),
      accessors: literalAccessorsOf(node),
      ctor: undefined,
      fieldInits: [],
      paramProps: [],
    },
  });
}
