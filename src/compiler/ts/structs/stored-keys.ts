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
  isConditionalExpression,
  isConstructorDeclaration,
  isElementAccessExpression,
  isExpressionStatement,
  isForOfStatement,
  isFunctionLike,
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

function storesInConstructor(statement: Node, field: string): boolean {
  if (!isExpressionStatement(statement)) return false;
  const x = statement.expression;
  return (
    isBinaryExpression(x) &&
    x.operatorToken.kind === SyntaxKind.EqualsToken &&
    isPropertyAccessExpression(x.left) &&
    x.left.expression.kind === SyntaxKind.ThisKeyword &&
    x.left.name.text === field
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

const targetsOf = (n: Node): readonly Expression[] =>
  isForOfStatement(n) && !isVariableDeclarationList(n.initializer)
    ? [n.initializer]
    : writeTargets(n);

function writesInCode(cls: ClassDeclaration, field: string): boolean {
  const visit = (n: Node, inCode: boolean): true | undefined => {
    if (inCode && targetsOf(n).some((t) => namesProperty(t, field))) return true;
    const within = inCode || (isFunctionLike(n) && !isConstructorDeclaration(n));
    return n.forEachChild((c) => visit(c, within));
  };
  return visit(cls, false) === true;
}

function writesThroughATypeParameter(n: Node, field: string, isGeneric = false): boolean {
  if (isGeneric && targetsOf(n).some((t) => namesProperty(t, field))) return true;
  const { typeParameters } = n as { readonly typeParameters?: readonly Node[] };
  const within = isGeneric || (typeParameters?.length ?? 0) > 0;
  return n.forEachChild((c) => writesThroughATypeParameter(c, field, within) || undefined) ?? false;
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

function literalMayGive(node: Node, sought: Sought): true | undefined {
  const gives =
    isObjectLiteralExpression(node) &&
    sought.required.every((n) => node.properties.some((p) => nameOf(p) === n)) &&
    node.properties.some(
      (p) =>
        nameOf(p) === sought.field &&
        !(isPropertyAssignment(p) && isOneOf(p.initializer, sought.keys)),
    );
  return gives || node.forEachChild((c) => literalMayGive(c, sought)) ? true : undefined;
}

export function mayStoreOtherKey(
  declarer: CollectedStruct,
  sought: Sought,
  byName: ReadonlyMap<string, CollectedStruct>,
  file: SourceFile,
): boolean {
  const { field } = sought;
  if (literalMayGive(file, sought) || writesThroughATypeParameter(file, field)) return true;
  if (declarer.spelling !== 'class') return false;
  if (declarer.classNode === undefined || !storesItsOwn(declarer.classNode, field)) return true;
  const chain = new Set([declarer]);
  for (const struct of chain) {
    if (struct.mixins !== undefined) return true;
    for (const base of struct.bases ?? []) {
      const above = byName.get(base);
      if (above?.classNode === undefined) {
        if (above?.spelling !== 'interface') return true;
      } else if (writesInCode(above.classNode, field)) return true;
      else chain.add(above);
    }
  }
  return false;
}
