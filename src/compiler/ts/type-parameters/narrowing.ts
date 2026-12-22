import ts from 'typescript';

const COMPARES: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.InstanceOfKeyword,
  ts.SyntaxKind.InKeyword,
]);

const COMBINES: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.CommaToken,
]);

const isMemberOfAName = (n: ts.Node): boolean => {
  if (!ts.isPropertyAccessExpression(n)) return false;
  let of: ts.Expression = n.expression;
  while (ts.isParenthesizedExpression(of) || ts.isNonNullExpression(of)) of = of.expression;
  return ts.isIdentifier(of);
};

function addNamesIn(n: ts.Node, out: Set<string>): void {
  if (ts.isCallExpression(n) || ts.isNewExpression(n) || isMemberOfAName(n)) return;
  if (ts.isIdentifier(n)) out.add(n.text);
  ts.forEachChild(n, (child) => addNamesIn(child, out));
}

function canBeATest(call: ts.CallExpression): boolean {
  let at: ts.Node = call;
  for (;;) {
    const { parent } = at;
    const passes =
      ts.isParenthesizedExpression(parent) ||
      ts.isPrefixUnaryExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isSatisfiesExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      (ts.isBinaryExpression(parent) && COMPARES.has(parent.operatorToken.kind));
    if (!passes) break;
    at = parent;
  }
  const { parent } = at;
  if (ts.isBinaryExpression(parent)) {
    const by = parent.operatorToken.kind;
    return COMBINES.has(by) || by === ts.SyntaxKind.EqualsToken;
  }
  if (ts.isConditionalExpression(parent)) return true;
  if (ts.isReturnStatement(parent) || ts.isCallExpression(parent)) return false;
  return !ts.isPropertyAccessExpression(parent) && !ts.isElementAccessExpression(parent);
}

export function testedNames(within: ts.Node): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isBinaryExpression(n) && COMPARES.has(n.operatorToken.kind)) {
      addNamesIn(n.left, out);
      addNamesIn(n.right, out);
    }
    if (ts.isTypeOfExpression(n) || ts.isSwitchStatement(n)) addNamesIn(n.expression, out);
    if (ts.isCallExpression(n) && canBeATest(n)) {
      addNamesIn(n.expression, out);
      for (const argument of n.arguments) addNamesIn(argument, out);
    }
    ts.forEachChild(n, visit);
  };
  visit(within);
  return out;
}
