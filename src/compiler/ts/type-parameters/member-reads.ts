import ts from 'typescript';
import { declarationAt, type Scopes } from './scopes.js';
import { SUPPORTED_TYPE_NAMES } from '../type-map.js';
import { isKnownIntrinsic } from '../../../core/intrinsics.js';
import { testedNames, THIS } from './narrowing.js';

interface Name {
  readonly name: string;
  readonly within: ts.Node;
}

export interface Typed {
  readonly type: ts.TypeNode;
  readonly names: readonly Name[];
  readonly from?: Typed | undefined;
}

export interface MemberRead {
  readonly member: ts.Identifier;
  readonly of: Typed;
}

function outermostAround(at: ts.Node): ts.Node {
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
      ts.isDecorator(n),
  );
  if (holder === undefined || !ts.isClassElement(holder) || !ts.isClassLike(holder.parent))
    return undefined;
  const isStatic =
    ts.isClassStaticBlockDeclaration(holder) ||
    (ts.getCombinedModifierFlags(holder) & ts.ModifierFlags.Static) !== 0;
  const writesThis =
    ts.isFunctionLike(holder) &&
    holder.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === 'this');
  return isStatic || writesThis ? undefined : holder.parent;
}

function fieldOf(owner: ts.ClassLikeDeclaration, name: string): ts.TypeNode | undefined {
  const fields = owner.members.filter(
    (m) =>
      m.name?.getText() === name &&
      (ts.getCombinedModifierFlags(m) & ts.ModifierFlags.Static) === 0,
  );
  const parameters = owner.members
    .filter(ts.isConstructorDeclaration)
    .flatMap((c) => c.parameters.filter((p) => ts.isParameterPropertyDeclaration(p, c)))
    .filter((p) => ts.isIdentifier(p.name) && p.name.text === name);
  const [only, second] = [...fields, ...parameters];
  if (only === undefined || second !== undefined) return undefined;
  if (!ts.isPropertyDeclaration(only) && !ts.isParameter(only)) return undefined;
  return only.questionToken === undefined ? only.type : undefined;
}

export function memberReadsIn(sourceFile: ts.SourceFile, scopes: Scopes): readonly MemberRead[] {
  const elementOf = (t: ts.TypeNode): ts.TypeNode | undefined => {
    if (ts.isParenthesizedTypeNode(t)) return elementOf(t.type);
    if (ts.isTypeOperatorNode(t) && t.operator === ts.SyntaxKind.ReadonlyKeyword)
      return elementOf(t.type);
    if (ts.isArrayTypeNode(t)) return t.elementType;
    const isArray =
      ts.isTypeReferenceNode(t) &&
      ts.isIdentifier(t.typeName) &&
      t.typeName.text === 'array' &&
      declarationAt(scopes, 'array', t, 'type') === undefined;
    return isArray ? t.typeArguments?.[0] : undefined;
  };

  const elementIn = (list: Typed | undefined): Typed | undefined => {
    const type = list && elementOf(list.type);
    return type && { type, names: [], from: list };
  };

  const initial = new Map<ts.VariableDeclaration, Typed | undefined>();

  const variable = (d: ts.VariableDeclaration, at: ts.Node): Typed | undefined => {
    if (!ts.isIdentifier(d.name)) return undefined;
    if (d.type !== undefined) return { type: d.type, names: [] };
    const holder = d.parent.parent;
    if (ts.isForOfStatement(holder) && holder.awaitModifier === undefined)
      return at.pos >= holder.statement.pos ? elementIn(typed(holder.expression)) : undefined;
    if (!ts.isVariableStatement(holder) || d.initializer === undefined || at.pos <= d.end)
      return undefined;
    if (!initial.has(d)) initial.set(d, typed(d.initializer));
    return initial.get(d);
  };

  const typed = (e: ts.Expression): Typed | undefined => {
    if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e))
      return typed(e.expression);
    if (ts.isAsExpression(e)) return { type: e.type, names: [] };
    if (ts.isElementAccessExpression(e))
      return e.questionDotToken !== undefined || ts.isStringLiteralLike(e.argumentExpression)
        ? undefined
        : elementIn(typed(e.expression));
    if (ts.isPropertyAccessExpression(e)) {
      if (e.expression.kind !== ts.SyntaxKind.ThisKeyword) return undefined;
      const owner = classOfThis(e);
      const type = owner && fieldOf(owner, e.name.text);
      if (type === undefined || owner === undefined) return undefined;
      const within = outermostAround(owner);
      return { type, names: [e.name.text, THIS].map((name) => ({ name, within })) };
    }
    if (!ts.isIdentifier(e)) return undefined;
    const found = declarationAt(scopes, e.text, e, 'value');
    if (found === undefined || found === 'unclear') return undefined;
    const own = { name: e.text, within: outermostAround(found) };
    if (ts.isVariableDeclaration(found)) {
      const from = variable(found, e);
      return from && { type: from.type, names: [own], from };
    }
    const plain =
      ts.isParameter(found) &&
      found.questionToken === undefined &&
      found.dotDotDotToken === undefined;
    return plain && found.type !== undefined ? { type: found.type, names: [own] } : undefined;
  };

  const out: MemberRead[] = [];
  const visit = (at: ts.Node): void => {
    if (ts.isPropertyAccessExpression(at) && ts.isIdentifier(at.name) && !at.questionDotToken) {
      const of = typed(at.expression);
      if (of !== undefined) out.push({ of, member: at.name });
    }
    if (ts.isVariableDeclaration(at) && ts.isObjectBindingPattern(at.name) && at.initializer) {
      const of = at.type === undefined ? typed(at.initializer) : { type: at.type, names: [] };
      for (const { propertyName, name, dotDotDotToken } of at.name.elements) {
        const member = propertyName ?? name;
        if (of !== undefined && dotDotDotToken === undefined && ts.isIdentifier(member))
          out.push({ of, member });
      }
    }
    ts.forEachChild(at, visit);
    if (ts.isVariableDeclaration(at) && at.initializer && ts.isVariableStatement(at.parent.parent))
      initial.set(at, typed(at.initializer));
  };
  visit(sourceFile);
  return out;
}

const CONVERSIONS: ReadonlySet<string> = new Set(SUPPORTED_TYPE_NAMES);

export function narrowedIn(scopes: Scopes): (of: Typed) => boolean {
  const tested = new Map<ts.Node, ReadonlySet<string>>();
  const isAmbient = (callee: ts.Expression): boolean =>
    ts.isIdentifier(callee) &&
    !scopes.has(callee.text) &&
    (isKnownIntrinsic(callee.text) || CONVERSIONS.has(callee.text));
  const isTested = ({ name, within }: Name): boolean => {
    const known = tested.get(within) ?? testedNames(within, isAmbient);
    tested.set(within, known);
    return known.has(name);
  };
  const answers = new Map<Typed, boolean>();
  return (of) => {
    const path: Typed[] = [];
    let answer = false;
    for (let at: Typed | undefined = of; at !== undefined && !answer; at = at.from) {
      const known = answers.get(at);
      if (known === false) break;
      path.push(at);
      answer = known ?? at.names.some(isTested);
    }
    for (const at of path) if (!answer || at === of) answers.set(at, answer);
    return answer;
  };
}
