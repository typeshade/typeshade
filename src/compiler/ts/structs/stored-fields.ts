import { SyntaxKind } from 'typescript/ast';
import type {
  ClassLikeDeclaration,
  Node,
  PropertyAccessExpression,
  PropertyDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isFunctionExpression,
  isIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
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

function readsThis(at: Node): boolean {
  if (at.kind === SyntaxKind.ThisKeyword) return true;
  let found = false;
  at.forEachChild((child) => {
    found = found || readsThis(child);
  });
  return found;
}

function canStore(field: PropertyDeclaration): boolean {
  const held = field.initializer!;
  return !isReadonlyMember(field) && !!functionTypeOf(field.type) && !readsThis(held);
}

function baseNameOf(cls: ClassLikeDeclaration): string | undefined {
  const base = cls.heritageClauses?.find((c) => c.token === SyntaxKind.ExtendsKeyword)?.types[0];
  return base !== undefined && isIdentifier(base.expression) ? base.expression.text : undefined;
}

function classesOf(at: Node): ClassLikeDeclaration[] {
  const found: ClassLikeDeclaration[] = [];
  const walk = (n: Node): void => {
    if (isClassLikeDeclaration(n)) found.push(n);
    n.forEachChild(walk);
  };
  walk(at);
  return found;
}

function familyOf(cls: ClassLikeDeclaration): ClassLikeDeclaration[] {
  const all = classesOf(cls.getSourceFile());
  const family = new Set([cls]);
  const related = (a: ClassLikeDeclaration, b: ClassLikeDeclaration): boolean =>
    (a.name !== undefined && baseNameOf(b) === a.name.text) ||
    (b.name !== undefined && baseNameOf(a) === b.name.text);
  for (let grew = true; grew;) {
    grew = false;
    for (const other of all) {
      if (family.has(other) || ![...family].some((own) => related(own, other))) continue;
      family.add(other);
      grew = true;
    }
  }
  return [...family];
}

function sameFieldAcrossTheChain(field: PropertyDeclaration): PropertyDeclaration[] {
  const name = field.name.getText(field.getSourceFile());
  const cls = field.parent;
  if (!isClassLikeDeclaration(cls)) return [field];
  return familyOf(cls).flatMap((c) =>
    c.members.filter(
      (m): m is PropertyDeclaration =>
        isPropertyDeclaration(m) &&
        m.name.getText(m.getSourceFile()) === name &&
        m.initializer !== undefined &&
        (isArrowFunction(m.initializer) || isFunctionExpression(m.initializer)),
    ),
  );
}

function readsInPlace(x: Node): boolean {
  if (isIdentifier(x) || x.kind === SyntaxKind.ThisKeyword) return true;
  return isPropertyAccessExpression(x) && readsInPlace(x.expression);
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
  if (known.has(fieldOf(held))) return false;
  const fields = sameFieldAcrossTheChain(fieldOf(held));
  if (!fields.every(canStore)) return false;
  const asked = wanted.get(sourceFile) ?? new Set<PropertyDeclaration>();
  wanted.set(sourceFile, asked);
  for (const field of fields) asked.add(field);
  return true;
}

export function settleStoredFields(sourceFile: SourceFile): boolean {
  const asked = wanted.get(sourceFile);
  wanted.delete(sourceFile);
  for (const field of asked ?? []) known.add(field);
  if (asked !== undefined) forgetFunctionValueMembers(sourceFile);
  return asked !== undefined;
}
