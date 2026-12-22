import ts from 'typescript';
import { fileFunctionNamed } from '../file-function.js';
import { namespaceClassAt } from '../namespaces.js';
import { isReadonlyArrayOperator } from '../type-map/readonly-array.js';

const VALUE_TYPE =
  /^(f16|f32|f64|i32|u32|bool|number|boolean|string|Map|Set|ReadonlyMap|ReadonlySet|vec[234][fiuh]?|mat[234]x[234][fh]?|mat[234][fh]?|atomic|texture\w*|sampler\w*|builtin|location)$/;

function startsAtANamespace(name: ts.QualifiedName): boolean {
  let root: ts.EntityName = name;
  while (ts.isQualifiedName(root)) root = root.left;
  const { text } = root;
  for (let at: ts.Node | undefined = name.parent; at !== undefined; at = at.parent) {
    if (!ts.isSourceFile(at) && !ts.isModuleBlock(at)) continue;
    if (at.statements.some((st) => ts.isModuleDeclaration(st) && st.name.text === text))
      return true;
  }
  return false;
}

function namesATypeParameter(name: ts.Identifier): boolean {
  for (let at: ts.Node | undefined = name.parent; at !== undefined; at = at.parent) {
    const declared =
      ts.isFunctionLike(at) || ts.isClassLike(at) || ts.isTypeAliasDeclaration(at)
        ? at.typeParameters
        : undefined;
    if (declared?.some((p) => p.name.text === name.text)) return true;
  }
  return false;
}

export function writesAnObject(type: ts.TypeNode | undefined, sourceFile: ts.SourceFile): boolean {
  const seen = new Set<string>();
  let at = type;
  while (at !== undefined) {
    while (ts.isParenthesizedTypeNode(at)) at = at.type;
    if (isReadonlyArrayOperator(at)) return true;
    if (ts.isUnionTypeNode(at)) {
      return at.types.some(
        (t) =>
          t.kind !== ts.SyntaxKind.UndefinedKeyword &&
          !(ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword) &&
          writesAnObject(t, sourceFile),
      );
    }
    if (ts.isArrayTypeNode(at) || ts.isTypeLiteralNode(at) || ts.isTupleTypeNode(at)) return true;
    if (!ts.isTypeReferenceNode(at)) return false;
    if (ts.isQualifiedName(at.typeName)) return startsAtANamespace(at.typeName);
    const name = at.typeName.text;
    if (name === 'array' || name === 'Array' || name === 'ReadonlyArray') return true;
    if (name === 'uniform' || name === 'storage' || name === 'override' || name === 'workgroup') {
      at = at.typeArguments?.[0];
      continue;
    }
    if (seen.has(name)) return false;
    seen.add(name);
    if (namesATypeParameter(at.typeName)) return true;
    if (namespaceClassAt(at.typeName, name) !== undefined) return true;
    let alias: ts.TypeNode | undefined;
    let declared = false;
    for (const st of sourceFile.statements) {
      if (ts.isTypeAliasDeclaration(st) && st.name.text === name) alias = st.type;
      if ((ts.isClassDeclaration(st) || ts.isInterfaceDeclaration(st)) && st.name?.text === name)
        declared = true;
    }
    if (declared) return true;
    if (alias === undefined) return !VALUE_TYPE.test(name);
    at = alias;
  }
  return false;
}

export function bare(e: ts.Expression): ts.Expression {
  let x = e;
  while (
    ts.isParenthesizedExpression(x) ||
    ts.isNonNullExpression(x) ||
    ts.isAsExpression(x) ||
    ts.isSatisfiesExpression(x)
  )
    x = x.expression;
  return x;
}

export function rootOf(place: ts.Expression): { name: ts.Identifier; whole: boolean } | undefined {
  let at = bare(place);
  let whole = true;
  for (;;) {
    if (ts.isIdentifier(at)) return { name: at, whole };
    if (ts.isPropertyAccessExpression(at) || ts.isElementAccessExpression(at)) {
      at = bare(at.expression);
      whole = false;
    } else return undefined;
  }
}

export const ARRAY_MUTATORS = new Set(['push', 'fill']);

export const fileFunction = (call: ts.CallExpression): ts.FunctionDeclaration | undefined =>
  fileFunctionNamed(call.expression);

export function writeTargets(node: ts.Node): readonly ts.Expression[] {
  if (ts.isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    if (k < ts.SyntaxKind.FirstAssignment || k > ts.SyntaxKind.LastAssignment) return [];
    const left = bare(node.left);
    if (k === ts.SyntaxKind.EqualsToken && ts.isArrayLiteralExpression(left)) {
      return left.elements.filter((e) => !ts.isOmittedExpression(e) && !ts.isSpreadElement(e));
    }
    return [node.left];
  }
  if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
    const k = node.operator;
    return k === ts.SyntaxKind.PlusPlusToken || k === ts.SyntaxKind.MinusMinusToken
      ? [node.operand]
      : [];
  }
  return [];
}

export function declaresAgain(scope: ts.Node, name: string): boolean {
  const named = (list: ts.VariableDeclarationList): boolean =>
    list.declarations.some((d) => ts.isIdentifier(d.name) && d.name.text === name);
  if (ts.isBlock(scope) || ts.isCaseClause(scope) || ts.isDefaultClause(scope)) {
    return scope.statements.some((st) => ts.isVariableStatement(st) && named(st.declarationList));
  }
  if (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) {
    const init = scope.initializer;
    return init !== undefined && ts.isVariableDeclarationList(init) && named(init);
  }
  if (ts.isFunctionLike(scope)) {
    return scope.parameters.some((q) => ts.isIdentifier(q.name) && q.name.text === name);
  }
  return false;
}
