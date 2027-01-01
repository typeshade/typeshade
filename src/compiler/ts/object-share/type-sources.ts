import type {
  CallExpression,
  Expression,
  Identifier,
  Node,
  PropertyDeclaration,
  TypeNode,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBindingElement,
  isCallExpression,
  isClassDeclaration,
  isElementAccessExpression,
  isForOfStatement,
  isIdentifier,
  isImportDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isNewExpression,
  isNonNullExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isTupleTypeNode,
  isTypeLiteralNode,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { SyntaxKind } from 'typescript/ast';
import { builtinCalleeNames } from '../builtin-names.js';
import { functionsGivenBy } from '../object-reference/callees.js';
import { memberOf, ownerNamed } from '../object-reference/class-lines.js';
import { literalFieldsNamed } from '../object-reference/literal-members.js';
import { fileFunction } from '../object-reference/places.js';
import { ownerOfThis } from '../object-reference/this-owner.js';
import type { Reader } from '../source-types.js';
import { elementType } from '../source-types/element-type.js';
import { membersNamed } from '../source-types/members.js';
import { isOptional } from '../type-parameters/optional-member.js';
import {
  followed,
  hasNumbersInside,
  importsAName,
  LISTS,
  ownersOfType,
  type FieldsOwner,
} from './declared-types.js';
import { isArithmetic, isNumber } from './number-values.js';
import { isAssertion } from '../syntax/wrapper.js';

export type TypeSource =
  { readonly type: TypeNode } | { readonly made: Expression } | 'numbers' | 'unknown';

type Sources = readonly TypeSource[];

const UNKNOWN: Sources = ['unknown'];

const typed = (type: TypeNode | undefined): Sources => (type === undefined ? UNKNOWN : [{ type }]);

const isObjectMade = (e: Expression): boolean =>
  isNewExpression(e) || isObjectLiteralExpression(e) || isArrayLiteralExpression(e);

const isMethod = (m: Node): boolean => isMethodDeclaration(m) || isMethodSignatureDeclaration(m);

const isThis = (e: Expression): boolean =>
  e.kind === SyntaxKind.ThisKeyword || e.kind === SyntaxKind.SuperKeyword;

const nameOf = (m: Node): string | undefined => (m as { name?: { text?: string } }).name?.text;

const heldBy = (owner: FieldsOwner, name: string): readonly Node[] =>
  isTypeLiteralNode(owner)
    ? [...owner.members].filter((m) => nameOf(m) === name)
    : memberOf(owner, name);

function membersIn(holder: TypeSource, name: string): readonly Node[] {
  if (typeof holder === 'string') return [];
  if ('type' in holder) return ownersOfType(holder.type).flatMap((o) => heldBy(o, name));
  const { made } = holder;
  if (!isNewExpression(made) || !isIdentifier(made.expression)) return [];
  const owner = ownerNamed(made.expression.text, made.getSourceFile());
  return owner === undefined ? [] : memberOf(owner, name);
}

export function typeSources(place: Expression, reader: Reader): Sources {
  const reading = new Set<Node>();
  return of(place);

  function of(written: Expression): Sources {
    let e = written;
    while (isParenthesizedExpression(e) || isNonNullExpression(e) || isSatisfiesExpression(e))
      e = e.expression;
    if (isAssertion(e)) return e.type.getText() === 'const' ? of(e.expression) : typed(e.type);
    if (reading.has(e)) return UNKNOWN;
    reading.add(e);
    const found = ofBare(e);
    reading.delete(e);
    return found;
  }

  function ofBare(e: Expression): Sources {
    if (isIdentifier(e)) return ofName(e);
    if (isPropertyAccessExpression(e)) return ofField(e.expression, e.name.text);
    if (isElementAccessExpression(e)) return of(e.expression).flatMap(ofElements);
    if (isCallExpression(e)) return ofCall(e);
    if (isObjectMade(e)) return [{ made: e }];
    return isNumber(e) ? ['numbers'] : UNKNOWN;
  }

  function ofName(name: Identifier): Sources {
    const d = reader.declOf(name.text, name);
    if (d === undefined || isBindingElement(d) || isOptional(d)) return UNKNOWN;
    if (d.type !== undefined) return typed(d.type);
    const list = d.parent;
    if (isVariableDeclarationList(list) && isForOfStatement(list.parent))
      return of(list.parent.expression).flatMap(ofElements);
    return d.initializer === undefined ? UNKNOWN : of(d.initializer);
  }

  function ofField(receiver: Expression, name: string): Sources {
    if (isThis(receiver)) {
      const owner = ownerOfThis(receiver).parent as Node | undefined;
      const isOfAClass = owner !== undefined && isClassDeclaration(owner);
      return ofMembers(isOfAClass ? memberOf(owner, name) : [], name);
    }
    return of(receiver).flatMap((holder): Sources => {
      const isOfNumbers =
        holder === 'numbers' ||
        (typeof holder === 'object' && 'type' in holder && hasNumbersInside(holder.type));
      return isOfNumbers ? ['numbers'] : ofMembers(membersIn(holder, name), name);
    });
  }

  function ofMembers(members: readonly Node[], name: string): Sources {
    return members.length > 0 ? members.flatMap(ofMember) : ofAnyField(name);
  }

  function ofAnyField(name: string): Sources {
    const { sourceFile } = reader;
    if (sourceFile.statements.some(isImportDeclaration)) return UNKNOWN;
    const found = [
      ...membersNamed(name, sourceFile).flatMap(ofMember),
      ...literalFieldsNamed(name, sourceFile).flatMap(of),
    ];
    return found.length > 0 ? found : ['numbers'];
  }

  function ofMember(m: Node): Sources {
    if (isMethod(m) || isOptional(m)) return UNKNOWN;
    const { type, initializer } = m as PropertyDeclaration;
    return type === undefined && initializer !== undefined ? of(initializer) : typed(type);
  }

  function ofElements(list: TypeSource): Sources {
    if (typeof list === 'string') return [list];
    if ('type' in list) {
      const at = followed(list.type);
      if (hasNumbersInside(at)) return ['numbers'];
      return isTupleTypeNode(at) ? at.elements.flatMap(typed) : typed(elementType(at));
    }
    const { made } = list;
    if (isCallExpression(made) && made.typeArguments !== undefined)
      return typed(made.typeArguments[0]);
    const values = isCallExpression(made)
      ? made.arguments
      : isArrayLiteralExpression(made)
        ? made.elements
        : [];
    if (values.length === 0) return UNKNOWN;
    if (values.every(isArithmetic)) return ['numbers'];
    return values.every(isObjectMade) ? values.map((v) => ({ made: v })) : UNKNOWN;
  }

  function ofCall(e: CallExpression): Sources {
    const callee = e.expression;
    const called = reader.localFunction(e) ?? fileFunction(e);
    if (called !== undefined) return typed(called.type);
    if (!isIdentifier(callee) || callee.text === 'select') return UNKNOWN;
    const isDeclared =
      reader.declOf(callee.text, callee) !== undefined ||
      functionsGivenBy(callee).length > 0 ||
      importsAName(callee.text, reader.sourceFile);
    if (isDeclared) return UNKNOWN;
    if (callee.text === 'structuredClone') return e.arguments.flatMap(of);
    if (LISTS.has(callee.text)) return [{ made: e }];
    return builtinCalleeNames().includes(callee.text) ? ['numbers'] : UNKNOWN;
  }
}
