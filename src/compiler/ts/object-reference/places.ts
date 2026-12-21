import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  FunctionDeclaration,
  Identifier,
  Node,
  SourceFile,
  Statement,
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
  isDefaultClause,
  isElementAccessExpression,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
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
  isSatisfiesExpression,
  isSpreadElement,
  isTupleTypeNode,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { isReadonlyArrayOperator } from '../type-map/readonly-array.js';
import { isCodeSignature } from '../syntax/code-signature.js';

const VALUE_TYPE =
  /^(f16|f32|f64|i32|u32|bool|number|boolean|string|Map|Set|ReadonlyMap|ReadonlySet|vec[234][fiuh]?|mat[234]x[234][fh]?|mat[234][fh]?|atomic|texture\w*|sampler\w*|builtin|location)$/;

export function writesAnObject(
  type: TypeNode | undefined,
  sourceFile: SourceFile,
  seen = new Set<string>(),
): boolean {
  let at = type;
  while (at !== undefined && isParenthesizedTypeNode(at)) at = at.type;
  if (at === undefined) return false;
  if (isReadonlyArrayOperator(at)) return true;
  if (isUnionTypeNode(at)) {
    return at.types.some(
      (t) =>
        t.kind !== SyntaxKind.UndefinedKeyword &&
        !(isLiteralTypeNode(t) && t.literal.kind === SyntaxKind.NullKeyword) &&
        writesAnObject(t, sourceFile),
    );
  }
  if (isArrayTypeNode(at) || isTypeLiteralNode(at) || isTupleTypeNode(at)) return true;
  if (!isTypeReferenceNode(at) || !isIdentifier(at.typeName)) return false;
  return namedTypeWritesAnObject(at.typeName.text, at.typeArguments?.[0], sourceFile, seen);
}

export function namedTypeWritesAnObject(
  name: string,
  firstArgument: TypeNode | undefined,
  sourceFile: SourceFile,
  seen = new Set<string>(),
): boolean {
  if (name === 'array' || name === 'Array' || name === 'ReadonlyArray') return true;
  if (name === 'uniform' || name === 'storage' || name === 'override' || name === 'workgroup') {
    return writesAnObject(firstArgument, sourceFile, seen);
  }
  if (VALUE_TYPE.test(name) || seen.has(name)) return false;
  seen.add(name);
  let alias: TypeNode | undefined;
  let declared = false;
  for (const st of sourceFile.statements) {
    if (isTypeAliasDeclaration(st) && st.name.text === name) alias = st.type;
    if ((isClassDeclaration(st) || isInterfaceDeclaration(st)) && st.name?.text === name)
      declared = true;
  }
  if (declared) return true;
  return alias === undefined || writesAnObject(alias, sourceFile, seen);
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

export function fileFunction(
  call: CallExpression,
  sourceFile: SourceFile,
): FunctionDeclaration | undefined {
  const path: string[] = [];
  let at: Expression = call.expression;
  while (isPropertyAccessExpression(at)) {
    path.unshift(at.name.text);
    at = at.expression;
  }
  if (!isIdentifier(at)) return undefined;
  path.unshift(at.text);
  let statements: readonly Statement[] = sourceFile.statements;
  for (const [i, name] of path.entries()) {
    const last = i === path.length - 1;
    let next: readonly Statement[] | undefined;
    for (const st of statements) {
      if (last && isFunctionDeclaration(st) && st.name?.text === name && st.body) return st;
      if (!last && isModuleDeclaration(st) && st.name.text === name) {
        let b = st.body;
        while (b !== undefined && isModuleDeclaration(b)) b = b.body;
        if (b !== undefined && isModuleBlock(b)) next = b.statements;
      }
    }
    if (next === undefined) return undefined;
    statements = next;
  }
  return undefined;
}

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
