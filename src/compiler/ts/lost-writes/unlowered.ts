import ts from 'typescript';
import {
  anyMembersNamed,
  declarationNamed,
  isCalled,
  membersNamed,
  receiverOf,
} from './resolve.js';

type Declared = ts.FunctionLikeDeclaration;

function functionsOf(statement: ts.Statement): readonly Declared[] {
  const held = (e: ts.Expression | undefined): Declared[] =>
    e !== undefined && (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) ? [e] : [];
  if (ts.isFunctionDeclaration(statement)) return [statement];
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap((d) => held(d.initializer));
  if (!ts.isClassDeclaration(statement)) return [];
  return statement.members.flatMap((m) =>
    ts.isPropertyDeclaration(m)
      ? held(m.initializer)
      : ts.isMethodDeclaration(m) || ts.isConstructorDeclaration(m) || ts.isAccessor(m)
        ? [m]
        : [],
  );
}

export function declarationKey(node: ts.Node | undefined): ts.Node | undefined {
  if (node === undefined) return undefined;
  if (ts.isClassDeclaration(node))
    return node.members.find((m) => ts.isConstructorDeclaration(m) && m.body !== undefined) ?? node;
  if (
    (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) &&
    node.initializer !== undefined &&
    (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
  )
    return node.initializer;
  return node;
}

const isName = (node: ts.Identifier): boolean => {
  const parent = node.parent;
  if (ts.isShorthandPropertyAssignment(parent)) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === node) return true;
  if (ts.isLabeledStatement(parent) || ts.isBreakOrContinueStatement(parent)) return true;
  return (parent as ts.NamedDeclaration).name === node;
};

function referencesIn(fn: Declared, sourceFile: ts.SourceFile): Set<ts.Node> {
  const references = new Set<ts.Node>();
  const add = (nodes: readonly (ts.Node | undefined)[]): void => {
    for (const node of nodes) if (node !== undefined) references.add(declarationKey(node)!);
  };
  const destructure = (pattern: ts.ObjectBindingPattern, from: ts.Expression): void => {
    const receiver = receiverOf(from);
    for (const element of pattern.elements) {
      const key = element.propertyName ?? element.name;
      if (element.dotDotDotToken !== undefined) add(receiver?.holder.members ?? []);
      else if (ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isPrivateIdentifier(key))
        add(
          receiver === undefined
            ? anyMembersNamed(sourceFile, key.text, false)
            : membersNamed(receiver, key.text),
        );
    }
  };
  const access = (from: ts.Expression, name: string, called: boolean): void => {
    const receiver = receiverOf(from);
    add(
      receiver === undefined
        ? anyMembersNamed(sourceFile, name, called)
        : membersNamed(receiver, name),
    );
  };
  const visit = (node: ts.Node): void => {
    if (ts.isExpressionWithTypeArguments(node)) visit(node.expression);
    else if (ts.isTypeNode(node)) return;
    else if (ts.isIdentifier(node)) {
      if (!isName(node)) add([declarationNamed(node.text, node)]);
    } else if (ts.isPropertyAccessExpression(node)) {
      access(node.expression, node.name.text, isCalled(node));
      visit(node.expression);
    } else if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression)
    ) {
      access(node.expression, node.argumentExpression.text, isCalled(node));
      visit(node.expression);
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    )
      visit(node.right);
    else {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isObjectBindingPattern(node.name) &&
        node.initializer !== undefined
      )
        destructure(node.name, node.initializer);
      ts.forEachChild(node, visit);
    }
  };
  if (fn.body !== undefined) visit(fn.body);
  return references;
}

export function referencesOfUnlowered(
  sourceFile: ts.SourceFile,
  statements: readonly ts.Statement[],
  lowered: ReadonlySet<ts.Node | undefined>,
): readonly ReadonlySet<ts.Node>[] {
  const unlowered = statements.flatMap(functionsOf).filter((fn) => !lowered.has(fn));
  const pending = unlowered.map((fn) => ({
    fn,
    references: referencesIn(fn, sourceFile),
  }));
  return pending.map(({ references }) => {
    const all = new Set(references);
    for (const reference of all)
      for (const other of pending)
        if (other.fn === reference) for (const n of other.references) all.add(n);
    return all;
  });
}
