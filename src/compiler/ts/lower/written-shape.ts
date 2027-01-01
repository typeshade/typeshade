import { SyntaxKind } from 'typescript/ast';
import type {
  ClassLikeDeclaration,
  Expression,
  Node,
  NodeArray,
  SignatureDeclaration,
  TypeNode,
  TypeParameterDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrayTypeNode,
  isCallExpression,
  isClassDeclaration,
  isClassLikeDeclaration,
  isConditionalExpression,
  isElementAccessExpression,
  isForOfStatement,
  isIdentifier,
  isLiteralTypeNode,
  isNamedTupleMember,
  isNewExpression,
  isNonNullExpression,
  isNumericLiteral,
  isParameterDeclaration,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isTupleTypeNode,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeOperatorNode,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationOf } from '../abstract-const/declaration-of.js';
import type { WrittenInteger } from '../abstract-const/written-readings.js';
import { hasNoWrittenResult, hasNoWrittenType } from '../written-annotation.js';
import { structOfLowered } from './written-lowered.js';
import { declaredNamed, structShape } from './written-members.js';
import { constructorCallee } from '../abstract-const/constructor-callee.js';
import { isAssertion } from '../syntax/wrapper.js';

export type WrittenShape =
  | { readonly kind: 'scalar'; readonly type: WrittenInteger }
  | { readonly kind: 'array'; readonly element: WrittenShape }
  | { readonly kind: 'tuple'; readonly elements: readonly (WrittenShape | undefined)[] }
  | {
      readonly kind: 'struct';
      readonly name: string;
      readonly key: string;
      readonly member: (name: string) => WrittenShape | undefined;
    };

export type TypeArguments = ReadonlyMap<string, TypeNode>;

const NONE: TypeArguments = new Map();
const DEPTH = 16;
const RESOURCES = new Set(['storage', 'uniform', 'workgroup', 'privateVar']);

export const scalarShape = (type: WrittenInteger): WrittenShape => ({ kind: 'scalar', type });

export const arrayShape = (element: WrittenShape | undefined): WrittenShape | undefined =>
  element === undefined ? undefined : { kind: 'array', element };

export function uniformElement(shape: WrittenShape | undefined): WrittenShape | undefined {
  if (shape?.kind === 'array') return shape.element;
  if (shape?.kind !== 'tuple') return undefined;
  const [first, ...rest] = shape.elements;
  const same = JSON.stringify(first);
  return rest.every((s) => JSON.stringify(s) === same) ? first : undefined;
}

export const shapeAt = (shape: WrittenShape | undefined, i: number): WrittenShape | undefined =>
  shape?.kind === 'tuple' ? shape.elements[i] : uniformElement(shape);

export function elementShape(
  shape: WrittenShape | undefined,
  index: Expression | undefined,
): WrittenShape | undefined {
  return index !== undefined && isNumericLiteral(index)
    ? shapeAt(shape, Number(index.text))
    : uniformElement(shape);
}

export function typeArgumentsOf(
  declared: NodeArray<TypeParameterDeclaration> | undefined,
  given: NodeArray<TypeNode> | undefined,
): TypeArguments {
  const out = new Map<string, TypeNode>();
  declared?.forEach((p, i) => {
    const t = given?.[i];
    if (t !== undefined) out.set(p.name.text, t);
  });
  return out;
}

function isTypeParameter(name: string, at: Node): boolean {
  for (let n: Node | undefined = at; n !== undefined; n = n.parent) {
    const own = (n as { typeParameters?: NodeArray<TypeParameterDeclaration> }).typeParameters;
    if (own?.some((t) => t.name.text === name) === true) return true;
  }
  return false;
}

export function writtenTypeNode(decl: {
  readonly type?: TypeNode | undefined;
  readonly name: Node;
}): TypeNode | undefined {
  return hasNoWrittenType(decl as VariableDeclaration, decl.name.getSourceFile())
    ? undefined
    : decl.type;
}

export function writtenResultNode(fn: SignatureDeclaration): TypeNode | undefined {
  return hasNoWrittenResult(fn, fn.getSourceFile()) ? undefined : fn.type;
}

export function shapeOfType(
  node: TypeNode | undefined,
  args: TypeArguments = NONE,
  depth = 0,
): WrittenShape | undefined {
  if (node === undefined || depth > DEPTH) return undefined;
  const of = (t: TypeNode | undefined) => shapeOfType(t, args, depth + 1);
  if (isParenthesizedTypeNode(node)) return of(node.type);
  if (isTypeOperatorNode(node)) return of(node.type);
  if (isArrayTypeNode(node)) return arrayShape(of(node.elementType));
  if (isTupleTypeNode(node)) {
    const elements = node.elements.map((e) => of(isNamedTupleMember(e) ? e.type : e));
    return elements.some((e) => e !== undefined) ? { kind: 'tuple', elements } : undefined;
  }
  if (isTypeLiteralNode(node)) return structShape('the object', node, args, depth + 1);
  if (isUnionTypeNode(node)) {
    const present = node.types.filter(
      (t) =>
        t.kind !== SyntaxKind.UndefinedKeyword &&
        !(isLiteralTypeNode(t) && t.literal.kind === SyntaxKind.NullKeyword),
    );
    return present.length === 1 ? of(present[0]) : undefined;
  }
  if (!isTypeReferenceNode(node) || !isIdentifier(node.typeName)) return undefined;
  const name = node.typeName.text;
  if (isTypeParameter(name, node)) {
    const given = args.get(name);
    return given === undefined ? undefined : shapeOfType(given, NONE, depth + 1);
  }
  const first = node.typeArguments?.[0];
  if (name === 'u32' || name === 'i32') return scalarShape(name);
  if (name === 'array' || name === 'Array' || name === 'ReadonlyArray') {
    return arrayShape(of(first));
  }
  if (RESOURCES.has(name)) return of(first);
  const declared = declaredNamed(name, node);
  if (declared === undefined) return undefined;
  const own = new Map<string, TypeNode>();
  declared.typeParameters?.forEach((p, i) => {
    const given = node.typeArguments?.[i];
    if (given === undefined) return;
    const passed =
      isTypeReferenceNode(given) && isIdentifier(given.typeName)
        ? args.get(given.typeName.text)
        : undefined;
    own.set(p.name.text, passed ?? given);
  });
  if (!isTypeAliasDeclaration(declared)) return structShape(name, declared, own, depth + 1);
  return isTypeLiteralNode(declared.type)
    ? structShape(name, declared.type, own, depth + 1)
    : shapeOfType(declared.type, own, depth + 1);
}

export function shapeOfValue(node: Expression | undefined, depth = 0): WrittenShape | undefined {
  if (node === undefined || depth > DEPTH) return undefined;
  const of = (e: Expression | undefined) => shapeOfValue(e, depth + 1);
  if (isParenthesizedExpression(node) || isNonNullExpression(node)) return of(node.expression);
  if (isAssertion(node) || isSatisfiesExpression(node)) return shapeOfType(node.type);
  if (isArrayLiteralExpression(node)) {
    return arrayShape(node.elements.map(of).find((s) => s !== undefined));
  }
  if (isConditionalExpression(node)) return of(node.whenTrue) ?? of(node.whenFalse);
  if (isNewExpression(node) && isIdentifier(node.expression)) {
    const c = declaredNamed(node.expression.text, node);
    return c !== undefined && isClassDeclaration(c)
      ? structShape(
          node.expression.text,
          c,
          typeArgumentsOf(c.typeParameters, node.typeArguments),
          depth + 1,
        )
      : undefined;
  }
  if (isCallExpression(node) && isIdentifier(node.expression)) {
    const callee = node.expression.text;
    const first = node.typeArguments?.[0];
    const made = constructorCallee(node);
    if (made === 'u32' || made === 'i32') return scalarShape(made);
    if (made === 'array') {
      return arrayShape(shapeOfType(first) ?? node.arguments.map(of).find((s) => s !== undefined));
    }
    return RESOURCES.has(callee) ? shapeOfType(first) : undefined;
  }
  if (isIdentifier(node) || isPropertyAccessExpression(node)) {
    const s = shapeOfPlace(node, depth + 1);
    return s?.kind === 'scalar' ? undefined : s;
  }
  return undefined;
}

export function shapeOfDeclaration(d: Node, depth = 0): WrittenShape | undefined {
  if (depth > DEPTH) return undefined;
  if (isParameterDeclaration(d)) {
    return shapeOfType(writtenTypeNode(d)) ?? shapeOfValue(d.initializer, depth + 1);
  }
  if (!isVariableDeclaration(d)) return undefined;
  const written = writtenTypeNode(d);
  if (written !== undefined) return shapeOfType(written);
  const loop = d.parent.parent;
  if (isForOfStatement(loop)) {
    const s = shapeOfValue(loop.expression, depth + 1);
    return uniformElement(s);
  }
  return shapeOfValue(d.initializer, depth + 1);
}

export function classAround(node: Node): ClassLikeDeclaration | undefined {
  for (let n: Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (isClassLikeDeclaration(n)) return n;
  }
  return undefined;
}

export function shapeOfPlace(node: Expression, depth = 0): WrittenShape | undefined {
  if (depth > DEPTH) return undefined;
  if (isParenthesizedExpression(node) || isNonNullExpression(node)) {
    return shapeOfPlace(node.expression, depth + 1);
  }
  if (isIdentifier(node)) {
    const d = declarationOf(node.text, node);
    return d === undefined ? undefined : shapeOfDeclaration(d, depth + 1);
  }
  if (isElementAccessExpression(node)) {
    return elementShape(shapeOfPlace(node.expression, depth + 1), node.argumentExpression);
  }
  if (!isPropertyAccessExpression(node)) return undefined;
  const base = node.expression;
  let s: WrittenShape | undefined;
  if (base.kind === SyntaxKind.ThisKeyword) {
    const c = classAround(node);
    s = c === undefined ? undefined : structShape(c.name?.text ?? 'this', c, NONE, depth + 1);
  } else {
    s = shapeOfPlace(base, depth + 1);
    if (s === undefined && isIdentifier(base) && declarationOf(base.text, base) === undefined) {
      const c = declaredNamed(base.text, base);
      if (c !== undefined && isClassDeclaration(c)) {
        s = structShape(base.text, c, NONE, depth + 1);
      }
    }
    if (s === undefined) s = shapeOfValue(base, depth + 1) ?? structOfLowered(base);
  }
  return s?.kind === 'struct' ? s.member(node.name.text) : undefined;
}
