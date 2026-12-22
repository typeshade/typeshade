import ts from 'typescript';

const COMPARES: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.InstanceOfKeyword,
  ts.SyntaxKind.InKeyword,
]);

export const THIS = 'this';

const unwrapped = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) ? unwrapped(e.expression) : e;

function addNamesIn(n: ts.Node, out: Set<string>): void {
  if (ts.isCallExpression(n) || ts.isNewExpression(n)) return;
  if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
    const of = unwrapped(n.expression);
    if (of.kind === ts.SyntaxKind.ThisKeyword) {
      const field = ts.isPropertyAccessExpression(n) ? n.name : n.argumentExpression;
      const isName = ts.isIdentifier(field) || ts.isPrivateIdentifier(field);
      out.add(
        (isName && ts.isPropertyAccessExpression(n)) || ts.isStringLiteralLike(field)
          ? field.text
          : THIS,
      );
      return;
    }
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(of)) return;
  }
  if (n.kind === ts.SyntaxKind.ThisKeyword) out.add(THIS);
  if (ts.isIdentifier(n)) out.add(n.text);
  ts.forEachChild(n, (child) => addNamesIn(child, out));
}

const ARITHMETIC: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
]);

function canBeATest(
  call: ts.CallExpression,
  isAmbient: (callee: ts.Expression) => boolean,
): boolean {
  let at: ts.Node = call;
  while (ts.isParenthesizedExpression(at.parent) || ts.isNonNullExpression(at.parent))
    at = at.parent;
  const { parent } = at;
  if (ts.isBinaryExpression(parent)) return !ARITHMETIC.has(parent.operatorToken.kind);
  if (ts.isCallExpression(parent) && parent.expression !== at) return !isAmbient(parent.expression);
  return !(
    ts.isReturnStatement(parent) ||
    ts.isPropertyAccessExpression(parent) ||
    ts.isElementAccessExpression(parent)
  );
}

export function testedNames(
  within: ts.Node,
  isAmbient: (callee: ts.Expression) => boolean,
): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isBinaryExpression(n) && COMPARES.has(n.operatorToken.kind)) {
      addNamesIn(n.left, out);
      addNamesIn(n.right, out);
    }
    if (ts.isTypeOfExpression(n) || ts.isSwitchStatement(n)) addNamesIn(n.expression, out);
    if (ts.isCallExpression(n) && !isAmbient(n.expression) && canBeATest(n, isAmbient)) {
      const { expression } = n;
      if (ts.isPropertyAccessExpression(expression)) {
        const of = unwrapped(expression.expression);
        addNamesIn(of, out);
      }
      for (const argument of n.arguments) addNamesIn(argument, out);
    }
    ts.forEachChild(n, visit);
  };
  visit(within);
  return out;
}
