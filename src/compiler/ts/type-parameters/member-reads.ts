import { ModifierFlags, SyntaxKind } from 'typescript/ast';
import type {
  ClassLikeDeclaration,
  Expression,
  Identifier,
  Node,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  findAncestor,
  isArrayTypeNode,
  isClassElement,
  isClassLikeDeclaration,
  isClassStaticBlockDeclaration,
  isConstructorDeclaration,
  isDecorator,
  isElementAccessExpression,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isNonNullExpression,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isParameterPropertyDeclaration,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSatisfiesExpression,
  isTypeOperatorNode,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableStatement,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import { declaredNameOf } from '../syntax/declared-name.js';
import { isOptional } from './optional-member.js';
import { isCodeSignature } from '../syntax/code-signature.js';
import { declarationAt, type Scopes } from './scopes.js';
import { SUPPORTED_TYPE_NAMES } from '../type-map.js';
import { isKnownIntrinsic } from '../../../core/intrinsics.js';
import { testedNames, THIS } from './narrowing.js';
import { isAssertion } from '../syntax/wrapper.js';

interface Name {
  readonly name: string;
  readonly within: Node;
}

export interface Typed {
  readonly type: TypeNode;
  readonly names: readonly Name[];
  readonly from?: Typed | undefined;
}

export interface MemberRead {
  readonly member: Identifier;
  readonly of: Typed;
}

export function outermostAround(at: Node): Node {
  let outermost: Node = at;
  for (let n: Node | undefined = at; n !== undefined; n = n.parent)
    if (isCodeSignature(n) || isClassLikeDeclaration(n)) outermost = n;
  return outermost;
}

function classOfThis(at: Node): ClassLikeDeclaration | undefined {
  const holder = findAncestor(
    at,
    (n) =>
      isClassElement(n) ||
      isObjectLiteralExpression(n) ||
      isFunctionDeclaration(n) ||
      isFunctionExpression(n) ||
      isDecorator(n),
  );
  if (holder === undefined || !isClassElement(holder) || !isClassLikeDeclaration(holder.parent))
    return undefined;
  const isStatic =
    isClassStaticBlockDeclaration(holder) ||
    (getCombinedModifierFlags(holder) & ModifierFlags.Static) !== 0;
  const writesThis =
    isCodeSignature(holder) &&
    holder.parameters.some((p) => isIdentifier(p.name) && p.name.text === 'this');
  return isStatic || writesThis ? undefined : holder.parent;
}

function fieldOf(owner: ClassLikeDeclaration, name: string): TypeNode | undefined {
  const fields = owner.members.filter(
    (m) =>
      declaredNameOf(m)?.getText() === name &&
      (getCombinedModifierFlags(m) & ModifierFlags.Static) === 0,
  );
  const parameters = owner.members
    .filter(isConstructorDeclaration)
    .flatMap((c) => c.parameters.filter((p) => isParameterPropertyDeclaration(p, c)))
    .filter((p) => isIdentifier(p.name) && p.name.text === name);
  const [only, second] = [...fields, ...parameters];
  if (only === undefined || second !== undefined) return undefined;
  if (!isPropertyDeclaration(only) && !isParameterDeclaration(only)) return undefined;
  return isOptional(only) ? undefined : only.type;
}

export function memberReadsIn(sourceFile: SourceFile, scopes: Scopes): readonly MemberRead[] {
  const elementOf = (t: TypeNode): TypeNode | undefined => {
    if (isParenthesizedTypeNode(t)) return elementOf(t.type);
    if (isTypeOperatorNode(t) && t.operator === SyntaxKind.ReadonlyKeyword)
      return elementOf(t.type);
    if (isArrayTypeNode(t)) return t.elementType;
    const isArray =
      isTypeReferenceNode(t) &&
      isIdentifier(t.typeName) &&
      t.typeName.text === 'array' &&
      declarationAt(scopes, 'array', t, 'type') === undefined;
    return isArray ? t.typeArguments?.[0] : undefined;
  };

  const elementIn = (list: Typed | undefined): Typed | undefined => {
    const type = list && elementOf(list.type);
    return type && { type, names: [], from: list };
  };

  const initial = new Map<VariableDeclaration, Typed | undefined>();

  const variable = (d: VariableDeclaration, at: Node): Typed | undefined => {
    if (!isIdentifier(d.name)) return undefined;
    if (d.type !== undefined) return { type: d.type, names: [] };
    const holder = d.parent.parent;
    if (isForOfStatement(holder) && holder.awaitModifier === undefined)
      return at.pos >= holder.statement.pos ? elementIn(typed(holder.expression)) : undefined;
    if (!isVariableStatement(holder) || d.initializer === undefined || at.pos <= d.end)
      return undefined;
    if (!initial.has(d)) initial.set(d, typed(d.initializer));
    return initial.get(d);
  };

  const typed = (e: Expression): Typed | undefined => {
    if (isParenthesizedExpression(e) || isNonNullExpression(e) || isSatisfiesExpression(e))
      return typed(e.expression);
    if (isAssertion(e)) return { type: e.type, names: [] };
    if (isElementAccessExpression(e))
      return e.questionDotToken !== undefined || isStringLiteralLikeNode(e.argumentExpression)
        ? undefined
        : elementIn(typed(e.expression));
    if (isPropertyAccessExpression(e)) {
      if (e.expression.kind !== SyntaxKind.ThisKeyword) return undefined;
      const owner = classOfThis(e);
      const type = owner && fieldOf(owner, e.name.text);
      if (type === undefined || owner === undefined) return undefined;
      const within = outermostAround(owner);
      return { type, names: [e.name.text, THIS].map((name) => ({ name, within })) };
    }
    if (!isIdentifier(e)) return undefined;
    const found = declarationAt(scopes, e.text, e, 'value');
    if (found === undefined || found === 'unclear') return undefined;
    const own = { name: e.text, within: outermostAround(found) };
    if (isVariableDeclaration(found)) {
      const from = variable(found, e);
      return from && { type: from.type, names: [own], from };
    }
    const plain =
      isParameterDeclaration(found) &&
      found.questionToken === undefined &&
      found.dotDotDotToken === undefined;
    return plain && found.type !== undefined ? { type: found.type, names: [own] } : undefined;
  };

  const out: MemberRead[] = [];
  const visit = (at: Node): void => {
    if (isPropertyAccessExpression(at) && isIdentifier(at.name) && !at.questionDotToken) {
      const of = typed(at.expression);
      if (of !== undefined) out.push({ of, member: at.name });
    }
    if (isVariableDeclaration(at) && isObjectBindingPattern(at.name) && at.initializer) {
      const of = at.type === undefined ? typed(at.initializer) : { type: at.type, names: [] };
      for (const { propertyName, name, dotDotDotToken } of at.name.elements) {
        const member = propertyName ?? name;
        if (of !== undefined && dotDotDotToken === undefined && member && isIdentifier(member))
          out.push({ of, member });
      }
    }
    at.forEachChild(visit);
    if (isVariableDeclaration(at) && at.initializer && isVariableStatement(at.parent.parent))
      initial.set(at, typed(at.initializer));
  };
  visit(sourceFile);
  return out;
}

const CONVERSIONS: ReadonlySet<string> = new Set(SUPPORTED_TYPE_NAMES);

export function narrowedIn(
  scopes: Scopes,
  isNoGuard: (callee: Expression) => boolean = (callee) =>
    isIdentifier(callee) &&
    !scopes.has(callee.text) &&
    (isKnownIntrinsic(callee.text) || CONVERSIONS.has(callee.text)),
): (of: Typed) => boolean {
  const tested = new Map<Node, ReadonlySet<string>>();
  const isTested = ({ name, within }: Name): boolean => {
    const known = tested.get(within) ?? testedNames(within, isNoGuard);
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
