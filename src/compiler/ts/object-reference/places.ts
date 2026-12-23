import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  EntityName,
  Expression,
  FunctionDeclaration,
  Identifier,
  Node,
  QualifiedName,
  SourceFile,
  TypeNode,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrayTypeNode,
  isAsExpression,
  isBinaryExpression,
  isBlock,
  isCaseClause,
  isClassDeclaration,
  isClassLikeDeclaration,
  isDefaultClause,
  isElementAccessExpression,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isIdentifier,
  isInterfaceDeclaration,
  isLiteralTypeNode,
  isModuleBlock,
  isModuleDeclaration,
  isNonNullExpression,
  isOmittedExpression,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isQualifiedName,
  isSatisfiesExpression,
  isSourceFile,
  isSpreadElement,
  isTupleTypeNode,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { fileFunctionNamed } from '../file-function.js';
import { namespaceClassAt } from '../namespaces.js';
import { isReadonlyArrayOperator } from '../type-map/readonly-array.js';
import { isCodeSignature } from '../syntax/code-signature.js';

const VALUE_TYPE =
  /^(f16|f32|f64|i32|u32|bool|number|boolean|string|Map|Set|ReadonlyMap|ReadonlySet|vec[234][fiuh]?|mat[234]x[234][fh]?|mat[234][fh]?|atomic|texture\w*|sampler\w*|builtin|location)$/;

function startsAtANamespace(name: QualifiedName): boolean {
  let root: EntityName = name;
  while (isQualifiedName(root)) root = root.left;
  const { text } = root;
  for (let at: Node | undefined = name.parent; at !== undefined; at = at.parent) {
    if (!isSourceFile(at) && !isModuleBlock(at)) continue;
    if (at.statements.some((st) => isModuleDeclaration(st) && st.name.text === text)) return true;
  }
  return false;
}

function namesATypeParameter(name: Identifier): boolean {
  for (let at: Node | undefined = name.parent; at !== undefined; at = at.parent) {
    const declared =
      isCodeSignature(at) || isClassLikeDeclaration(at) || isTypeAliasDeclaration(at)
        ? at.typeParameters
        : undefined;
    if (declared?.some((p) => p.name.text === name.text)) return true;
  }
  return false;
}

export function writesAnObject(
  type: TypeNode | undefined,
  sourceFile: SourceFile,
  followed: ReadonlySet<string> = new Set(),
): boolean {
  const seen = new Set(followed);
  let at = type;
  while (at !== undefined && isParenthesizedTypeNode(at)) at = at.type;
  if (at === undefined) return false;
  if (isReadonlyArrayOperator(at)) return true;
  if (isUnionTypeNode(at)) {
    return at.types.some(
      (t) =>
        t.kind !== SyntaxKind.UndefinedKeyword &&
        !(isLiteralTypeNode(t) && t.literal.kind === SyntaxKind.NullKeyword) &&
        writesAnObject(t, sourceFile, seen),
    );
  }
  if (isArrayTypeNode(at) || isTypeLiteralNode(at) || isTupleTypeNode(at)) return true;
  if (!isTypeReferenceNode(at)) return false;
  if (isQualifiedName(at.typeName)) return startsAtANamespace(at.typeName);
  return namedTypeWritesAnObject(at.typeName, at.typeArguments?.[0], sourceFile, seen);
}

export function namedTypeWritesAnObject(
  named: Identifier,
  firstArgument: TypeNode | undefined,
  sourceFile: SourceFile,
  seen = new Set<string>(),
): boolean {
  const name = named.text;
  if (name === 'array' || name === 'Array' || name === 'ReadonlyArray') return true;
  if (name === 'uniform' || name === 'storage' || name === 'override' || name === 'workgroup') {
    return writesAnObject(firstArgument, sourceFile, seen);
  }
  if (seen.has(name)) return false;
  seen.add(name);
  if (namesATypeParameter(named)) return true;
  if (namespaceClassAt(named, name) !== undefined) return true;
  let alias: TypeNode | undefined;
  let declared = false;
  for (const st of sourceFile.statements) {
    if (isTypeAliasDeclaration(st) && st.name.text === name) alias = st.type;
    if ((isClassDeclaration(st) || isInterfaceDeclaration(st)) && st.name?.text === name)
      declared = true;
  }
  if (declared) return true;
  if (alias === undefined) return !VALUE_TYPE.test(name);
  return writesAnObject(alias, sourceFile, seen);
}

export function bare(e: Expression): Expression {
  let x = e;
  while (
    isParenthesizedExpression(x) ||
    isNonNullExpression(x) ||
    isAsExpression(x) ||
    isSatisfiesExpression(x)
  )
    x = x.expression;
  return x;
}

export function rootOf(place: Expression): { name: Identifier; whole: boolean } | undefined {
  let at = bare(place);
  let whole = true;
  for (;;) {
    if (isIdentifier(at)) return { name: at, whole };
    if (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
      at = bare(at.expression);
      whole = false;
    } else return undefined;
  }
}

export const ARRAY_MUTATORS = new Set(['push', 'fill']);

export const fileFunction = (call: CallExpression): FunctionDeclaration | undefined =>
  fileFunctionNamed(call.expression);

export function writeTargets(node: Node): readonly Expression[] {
  if (isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    if (k < SyntaxKind.FirstAssignment || k > SyntaxKind.LastAssignment) return [];
    const left = bare(node.left);
    if (k === SyntaxKind.EqualsToken && isArrayLiteralExpression(left)) {
      return left.elements.filter((e) => !isOmittedExpression(e) && !isSpreadElement(e));
    }
    return [node.left];
  }
  if (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) {
    const k = node.operator;
    return k === SyntaxKind.PlusPlusToken || k === SyntaxKind.MinusMinusToken ? [node.operand] : [];
  }
  return [];
}

export function declaresAgain(scope: Node, name: string): boolean {
  const named = (list: VariableDeclarationList): boolean =>
    list.declarations.some((d) => isIdentifier(d.name) && d.name.text === name);
  if (isBlock(scope) || isCaseClause(scope) || isDefaultClause(scope)) {
    return scope.statements.some((st) => isVariableStatement(st) && named(st.declarationList));
  }
  if (isForStatement(scope) || isForOfStatement(scope) || isForInStatement(scope)) {
    const init = scope.initializer;
    return init !== undefined && isVariableDeclarationList(init) && named(init);
  }
  if (isCodeSignature(scope)) {
    return scope.parameters.some((q) => isIdentifier(q.name) && q.name.text === name);
  }
  return false;
}
