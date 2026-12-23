import { SyntaxKind } from 'typescript/ast';
import type {
  Node,
  PropertyAccessExpression,
  PropertyDeclaration,
  SourceFile,
} from 'typescript/ast';
import { isIdentifier, isPropertyAccessExpression } from 'typescript/ast/is';
import type { LoweringScope } from '../context.js';
import { isReadonlyMember } from '../class-names/member-modifiers.js';
import { forgetFunctionValueMembers } from '../function-values/state.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { functionTypeOf } from '../lower/function-types.js';
import { fileRunTable, nodeRunSet } from '../source-file/run-state.js';
import { fieldOf, isFieldFunction } from './field-function.js';

const known = nodeRunSet<PropertyDeclaration>();
const wanted = fileRunTable<Set<PropertyDeclaration>>();

export const isStoredField = (field: PropertyDeclaration): boolean => known.has(field);

function readsInPlace(x: Node): boolean {
  if (isIdentifier(x) || x.kind === SyntaxKind.ThisKeyword) return true;
  return isPropertyAccessExpression(x) && readsInPlace(x.expression);
}

function readsThis(at: Node): boolean {
  if (at.kind === SyntaxKind.ThisKeyword) return true;
  let found = false;
  at.forEachChild((child) => {
    found = found || readsThis(child);
  });
  return found;
}

export function wantStoredField(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  if (!readsInPlace(node.expression)) return false;
  const owner = scope.lower.expression(node.expression, sourceFile, scope, []);
  if (owner?.type.kind !== 'struct') return false;
  const found = memberFunctionOf(owner.type.name, node.name.text, 'method', scope);
  const held = found?.cf.node;
  if (held === undefined || !isFieldFunction(held)) return false;
  const field = fieldOf(held);
  if (known.has(field) || isReadonlyMember(field) || !functionTypeOf(field.type)) return false;
  if (readsThis(held)) return false;
  const asked = wanted.get(sourceFile) ?? new Set<PropertyDeclaration>();
  wanted.set(sourceFile, asked.add(field));
  return true;
}

export function settleStoredFields(sourceFile: SourceFile): boolean {
  const asked = wanted.get(sourceFile);
  wanted.delete(sourceFile);
  for (const field of asked ?? []) known.add(field);
  if (asked !== undefined) forgetFunctionValueMembers(sourceFile);
  return asked !== undefined;
}
