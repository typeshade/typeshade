import ts from 'typescript';
import { nameAt } from '../abstract-const/name-at.js';
import { declarationOfType, parameterNamed } from './constraints.js';

const NARROWS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.InstanceOfKeyword,
  ts.SyntaxKind.InKeyword,
]);

const names = (at: ts.Node, name: string): boolean =>
  (ts.isIdentifier(at) && at.text === name) ||
  (ts.forEachChild(at, (child) => names(child, name)) ?? false);

function isNarrowed(name: string, scope: ts.Node): boolean {
  const visit = (at: ts.Node): boolean => {
    const tests =
      (ts.isBinaryExpression(at) && NARROWS.has(at.operatorToken.kind)) ||
      ts.isTypeOfExpression(at) ||
      ts.isTypePredicateNode(at);
    if (tests && names(at, name)) return true;
    if (ts.isSwitchStatement(at) && names(at.expression, name)) return true;
    return ts.forEachChild(at, visit) ?? false;
  };
  return visit(scope);
}

const hasPredicate = (sourceFile: ts.SourceFile): boolean => {
  const visit = (at: ts.Node): boolean =>
    ts.isTypePredicateNode(at) || (ts.forEachChild(at, visit) ?? false);
  return visit(sourceFile);
};

function functionAround(at: ts.Node): ts.Node {
  let outermost: ts.Node = at;
  for (let n: ts.Node | undefined = at; n !== undefined; n = n.parent)
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) outermost = n;
  return outermost;
}

function classOfThis(at: ts.Node): ts.ClassLikeDeclaration | undefined {
  const holder = ts.findAncestor(
    at,
    (n) =>
      ts.isClassElement(n) ||
      ts.isObjectLiteralExpression(n) ||
      ts.isFunctionDeclaration(n) ||
      ts.isFunctionExpression(n) ||
      ts.isClassStaticBlockDeclaration(n) ||
      ts.isDecorator(n),
  );
  if (holder === undefined || !ts.isClassElement(holder)) return undefined;
  const isStatic =
    ts.isClassStaticBlockDeclaration(holder) ||
    (ts.getCombinedModifierFlags(holder) & ts.ModifierFlags.Static) !== 0;
  return !isStatic && ts.isClassLike(holder.parent) ? holder.parent : undefined;
}

function fieldOf(owner: ts.ClassLikeDeclaration, name: string): ts.TypeNode | undefined {
  const fields = owner.members.filter((m) => m.name !== undefined && m.name.getText() === name);
  const parameters = owner.members
    .filter(ts.isConstructorDeclaration)
    .flatMap((c) => c.parameters.filter((p) => ts.isParameterPropertyDeclaration(p, c)))
    .filter((p) => ts.isIdentifier(p.name) && p.name.text === name);
  const [only, second] = [...fields, ...parameters];
  if (only === undefined || second !== undefined) return undefined;
  if (!ts.isPropertyDeclaration(only) && !ts.isParameter(only)) return undefined;
  return only.questionToken === undefined ? only.type : undefined;
}

function elementOf(t: ts.TypeNode | undefined): ts.TypeNode | undefined {
  if (t === undefined) return undefined;
  if (ts.isParenthesizedTypeNode(t)) return elementOf(t.type);
  if (ts.isTypeOperatorNode(t) && t.operator === ts.SyntaxKind.ReadonlyKeyword)
    return elementOf(t.type);
  if (ts.isArrayTypeNode(t)) return t.elementType;
  const isArray =
    ts.isTypeReferenceNode(t) &&
    ts.isIdentifier(t.typeName) &&
    t.typeName.text === 'array' &&
    declarationOfType(t) === undefined;
  return isArray ? t.typeArguments?.[0] : undefined;
}

function writtenTypeOf(e: ts.Expression): ts.TypeNode | undefined {
  if (ts.isParenthesizedExpression(e)) return writtenTypeOf(e.expression);
  if (ts.isElementAccessExpression(e) && e.questionDotToken === undefined) {
    const index = e.argumentExpression;
    return ts.isStringLiteralLike(index) ? undefined : elementOf(writtenTypeOf(e.expression));
  }
  if (ts.isPropertyAccessExpression(e) && e.expression.kind === ts.SyntaxKind.ThisKeyword) {
    const owner = classOfThis(e);
    if (owner === undefined || isNarrowed(e.name.text, owner)) return undefined;
    return fieldOf(owner, e.name.text);
  }
  if (!ts.isIdentifier(e)) return undefined;
  const found = nameAt(e.text, e, 'value');
  if (!found || isNarrowed(e.text, functionAround(found))) return undefined;
  if (ts.isParameter(found)) {
    const plain =
      ts.isIdentifier(found.name) &&
      found.questionToken === undefined &&
      found.dotDotDotToken === undefined;
    return plain ? found.type : undefined;
  }
  if (!ts.isVariableDeclaration(found) || !ts.isIdentifier(found.name)) return undefined;
  if (found.type !== undefined) return found.type;
  if (!ts.isVariableStatement(found.parent.parent) || found.initializer === undefined)
    return undefined;
  return e.pos > found.end ? writtenTypeOf(found.initializer) : undefined;
}

export interface MemberRead {
  readonly parameter: ts.TypeParameterDeclaration;
  readonly member: ts.Identifier;
}

export function memberReadsOf(sourceFile: ts.SourceFile): readonly MemberRead[] {
  const out: MemberRead[] = [];
  const visit = (at: ts.Node): void => {
    if (ts.isPropertyAccessExpression(at) && ts.isIdentifier(at.name)) {
      const type = at.questionDotToken === undefined ? writtenTypeOf(at.expression) : undefined;
      const parameter = type === undefined ? undefined : parameterNamed(type);
      if (parameter !== undefined) out.push({ parameter, member: at.name });
    }
    if (ts.isVariableDeclaration(at) && ts.isObjectBindingPattern(at.name) && at.initializer) {
      const type = at.type === undefined ? writtenTypeOf(at.initializer) : at.type;
      const parameter = type === undefined ? undefined : parameterNamed(type);
      for (const { propertyName, name, dotDotDotToken } of at.name.elements) {
        const member = propertyName ?? name;
        if (parameter !== undefined && dotDotDotToken === undefined && ts.isIdentifier(member))
          out.push({ parameter, member });
      }
    }
    ts.forEachChild(at, visit);
  };
  if (!hasPredicate(sourceFile)) visit(sourceFile);
  return out;
}
