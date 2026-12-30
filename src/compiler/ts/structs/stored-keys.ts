// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  Expression,
  Node,
  ObjectLiteralElementLike,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isClassLikeDeclaration,
  isConditionalExpression,
  isConstructorDeclaration,
  isElementAccessExpression,
  isExpressionStatement,
  isForOfStatement,
  isObjectLiteralExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isSpreadAssignment,
  isStringLiteralLikeNode,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { KeySet } from '../key-types.js';
import { bare, writeTargets } from '../object-reference/places.js';
import type { CollectedStruct } from '../struct-model.js';

const isFieldOfThis = (x: Expression, field: string): boolean =>
  isPropertyAccessExpression(x) &&
  x.expression.kind === SyntaxKind.ThisKeyword &&
  x.name.text === field;

function storesInConstructor(statement: Node, field: string): boolean {
  if (!isExpressionStatement(statement)) return false;
  const x = statement.expression;
  return (
    isBinaryExpression(x) &&
    x.operatorToken.kind === SyntaxKind.EqualsToken &&
    isFieldOfThis(x.left, field)
  );
}

function storesItsOwn(cls: ClassDeclaration, field: string): boolean {
  const declared = cls.members
    .filter(isPropertyDeclaration)
    .find((m) => m.name.getText() === field);
  const { postfixToken } = (declared ?? {}) as { readonly postfixToken?: Node };
  const isUnset =
    postfixToken?.kind === SyntaxKind.ExclamationToken ||
    (declared?.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false);
  if (isUnset) return false;
  if (declared?.initializer !== undefined) return true;
  return cls.members.some(
    (m) =>
      isConstructorDeclaration(m) &&
      (m.parameters.some((p) => p.modifiers !== undefined && p.name.getText() === field) ||
        m.body?.statements.some((s) => storesInConstructor(s, field))),
  );
}

function namesProperty(target: Expression, field: string): boolean {
  const x = bare(target);
  if (isPropertyAccessExpression(x)) return x.name.text === field;
  if (isElementAccessExpression(x))
    return isStringLiteralLikeNode(x.argumentExpression) && x.argumentExpression.text === field;
  if (isBinaryExpression(x)) return namesProperty(x.left, field);
  if (isArrayLiteralExpression(x)) return x.elements.some((e) => namesProperty(e, field));
  return (
    isObjectLiteralExpression(x) &&
    x.properties.some((p) => isPropertyAssignment(p) && namesProperty(p.initializer, field))
  );
}

export interface Sought {
  readonly field: string;
  readonly keys: KeySet;
  readonly required: readonly string[];
}

const nameOf = (p: ObjectLiteralElementLike): string | undefined =>
  isSpreadAssignment(p) ? undefined : p.name.getText();

function isOneOf(value: Expression, keys: KeySet): boolean {
  const x = bare(value);
  if (isConditionalExpression(x)) return isOneOf(x.whenTrue, keys) && isOneOf(x.whenFalse, keys);
  return isStringLiteralLikeNode(x) && keys.includes(x.text);
}

function writeMayGive(n: Node, { field, keys }: Sought): boolean {
  const isLoop = isForOfStatement(n) && !isVariableDeclarationList(n.initializer);
  const targets = isLoop ? [n.initializer as Expression] : writeTargets(n);
  if (!targets.some((t) => namesProperty(t, field))) return false;
  const isPlain = isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken;
  return !(isPlain && isOneOf(n.right, keys));
}

function writesOfClassMayGive(cls: ClassDeclaration, sought: Sought): boolean {
  const visit = (n: Node): boolean =>
    writeMayGive(n, sought) ||
    (!isConstructorDeclaration(n) && (n.forEachChild((c) => visit(c) || undefined) ?? false));
  return visit(cls);
}

function isOnAnObjectOfARootClass(n: Node, field: string): boolean {
  if (!isBinaryExpression(n) || !isFieldOfThis(n.left, field)) return false;
  let at = n.parent;
  while (at !== undefined && !isClassLikeDeclaration(at)) at = at.parent;
  return at !== undefined && at.heritageClauses === undefined;
}

function literalMayGive(node: Node, sought: Sought): boolean {
  if (!isObjectLiteralExpression(node)) return false;
  const names = node.properties.map(nameOf);
  const spread = names.lastIndexOf(undefined);
  if (spread < 0 && !sought.required.every((n) => names.includes(n))) return false;
  const at = names.lastIndexOf(sought.field);
  if (at < spread) return true;
  const given = node.properties[at];
  if (given === undefined) return false;
  return !(isPropertyAssignment(given) && isOneOf(given.initializer, sought.keys));
}

const mayGiveOtherKey = (n: Node, sought: Sought): boolean =>
  literalMayGive(n, sought) ||
  (writeMayGive(n, sought) && !isOnAnObjectOfARootClass(n, sought.field)) ||
  (n.forEachChild((c) => mayGiveOtherKey(c, sought) || undefined) ?? false);

export function mayStoreOtherKey(
  declarer: CollectedStruct,
  sought: Sought,
  byName: ReadonlyMap<string, CollectedStruct>,
  file: SourceFile,
): boolean {
  const { field } = sought;
  if (mayGiveOtherKey(file, sought)) return true;
  if (declarer.spelling !== 'class') return false;
  if (declarer.classNode === undefined || !storesItsOwn(declarer.classNode, field)) return true;
  const chain = new Set([declarer]);
  for (const struct of chain) {
    if (struct.mixins !== undefined) return true;
    for (const base of struct.bases ?? []) {
      const above = byName.get(base);
      if (above?.classNode === undefined) {
        if (above?.spelling !== 'interface') return true;
      } else if (writesOfClassMayGive(above.classNode, sought)) return true;
      else chain.add(above);
    }
  }
  return false;
}
