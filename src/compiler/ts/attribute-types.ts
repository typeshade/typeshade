// Implements: Rule 6.6, Rule 6.7, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { NodeFlags } from 'typescript/ast';
import type {
  ClassElement,
  Decorator,
  Expression,
  Identifier,
  ModifierLike,
  Node,
  StringLiteral,
  TextRange,
  TypeElement,
  TypeNode,
  TypeReferenceNode,
} from 'typescript/ast';
import {
  canHaveDecorators,
  isDecorator,
  isIdentifier,
  isLiteralTypeNode,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isParameterDeclaration,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isStringLiteral,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import {
  createCallExpression,
  createDecorator,
  createIdentifier,
  createNodeArray,
} from 'typescript/ast/factory';
import { withSourceRange } from './synthesized-range.js';
import { optionLiteralOf, optionValueOf } from './option-value.js';
import { aliasTargetsOf } from './type-map/alias-targets.js';
import { namesInScope } from './unknown-names.js';
import { isOptionsArgument } from './options-object/is-options-argument.js';
import { optionsOf } from './options-object/read.js';
import type { Bindings } from './options-object/types.js';

export const ATTRIBUTE_TYPES: Readonly<Record<string, number>> = {
  builtin: 1,
  location: 1,
  inout: 0,
  out: 0,
};

export const MAX_CLIP_DISTANCES = 8;

export const MAX_LOCATION = 2147483647;

export function locationRefusal(argument: Expression | undefined): string {
  const bounded =
    argument !== undefined && isNumericLiteral(argument) && Number.isInteger(+argument.text);
  return bounded && +argument.text > MAX_LOCATION
    ? `@location takes one integer literal from 0 to ${String(MAX_LOCATION)}: @location(0).`
    : '@location takes one non-negative integer literal: @location(0).';
}

export function attributeArgumentsOf(ref: TypeReferenceNode): {
  readonly value?: TypeNode;
  readonly options?: TypeNode;
} {
  const args = ref.typeArguments ?? [];
  const name = (ref.typeName as Identifier).text;
  if (name === 'inout' || name === 'out') return args[0] === undefined ? {} : { value: args[0] };
  const second = args[1];
  if (name === 'builtin' && second !== undefined && isOptionsArgument(second))
    return { options: second };
  return {
    ...(second === undefined ? {} : { value: second }),
    ...(args[2] === undefined ? {} : { options: args[2] }),
  };
}

export function builtinNameOf(ref: TypeReferenceNode): string | undefined {
  const first = ref.typeArguments?.[0];
  if (first === undefined || !isLiteralTypeNode(first)) return undefined;
  const literal = first.literal;
  return isStringLiteral(literal) || isNoSubstitutionTemplateLiteral(literal)
    ? literal.text
    : undefined;
}

export function isBuiltinTypeLiteral(node: Node): node is StringLiteral {
  const literalType = node.parent;
  const ref = literalType?.parent;
  return (
    isStringLiteral(node) &&
    literalType !== undefined &&
    isLiteralTypeNode(literalType) &&
    ref !== undefined &&
    isTypeReferenceNode(ref) &&
    isIdentifier(ref.typeName) &&
    ref.typeName.text === 'builtin' &&
    ref.typeArguments?.[0] === literalType
  );
}

export function isAttributeType(node: TypeNode | undefined): node is TypeReferenceNode {
  return (
    node !== undefined &&
    isTypeReferenceNode(node) &&
    isIdentifier(node.typeName) &&
    Object.hasOwn(ATTRIBUTE_TYPES, node.typeName.text)
  );
}

function standsShadowed(node: TypeReferenceNode, name: string): boolean {
  return namesInScope(node, 'type')
    .slice(0, -1)
    .some((names) => names.includes(name));
}

function attributeTypeBehind(
  node: TypeNode | undefined,
  followed: ReadonlySet<string>,
  via: readonly TypeReferenceNode[],
): TypeReferenceNode | undefined {
  if (isAttributeType(node))
    return via.some((reference) =>
      standsShadowed(reference, (reference.typeName as Identifier).text),
    )
      ? undefined
      : node;
  if (
    node === undefined ||
    !isTypeReferenceNode(node) ||
    !isIdentifier(node.typeName) ||
    node.typeArguments !== undefined
  )
    return undefined;
  const name = node.typeName.text;
  const target = aliasTargetsOf(node.getSourceFile()).get(name);
  if (target === undefined || followed.has(name)) return undefined;
  return attributeTypeBehind(target, new Set([...followed, name]), [...via, node]);
}

export function attributeTypeOf(node: TypeNode | undefined): TypeReferenceNode | undefined {
  return attributeTypeBehind(node, new Set(), []);
}

export function attributeChainOf(type: TypeNode | undefined): readonly TypeReferenceNode[] {
  const chain: TypeReferenceNode[] = [];
  for (
    let ref = attributeTypeOf(type);
    ref !== undefined && !chain.includes(ref);
    ref = attributeTypeOf(attributeArgumentsOf(ref).value)
  )
    chain.push(ref);
  return chain;
}

export function valueTypeOf(node: TypeNode): TypeNode {
  let at: TypeNode = node;
  while (isAttributeType(at)) {
    const value = attributeArgumentsOf(at).value;
    if (value === undefined) return at;
    at = value;
  }
  return at;
}

const made = new WeakSet<Decorator>();
const cache = new WeakMap<Node, readonly Decorator[]>();

export function isTypeDecorator(d: Decorator): boolean {
  return made.has(d);
}

function place<T extends Node>(node: T, range: TextRange, parent: Node): T {
  withSourceRange(node, range);
  (node as { parent: Node }).parent = parent;
  return node;
}

function literalOf(node: TypeNode | undefined): Expression | undefined {
  if (node === undefined || !isLiteralTypeNode(node)) return undefined;
  return node.literal as Expression;
}

function resolvedLiteralOf(type: TypeNode, bindings: Bindings): Expression | undefined {
  const read = optionLiteralOf(type, bindings);
  return read.kind === 'literal' ? (read.node.literal as Expression) : undefined;
}

function optionArgumentsOf(
  name: string,
  value: TypeNode | undefined,
  bindings: Bindings,
): readonly Expression[] | undefined {
  if (value === undefined) return [];
  const read = optionLiteralOf(value, bindings);
  if (read.kind === 'unsupported' || (name === 'interpolate' && read.kind === 'namespaced'))
    return undefined;
  if (name !== 'interpolate' || read.kind !== 'tuple') {
    const literal = resolvedLiteralOf(value, bindings);
    return literal === undefined ? [] : [literal];
  }
  const kinds = read.elements.map((element) => optionLiteralOf(element, bindings).kind);
  if (kinds.includes('unsupported')) return undefined;
  const literals = read.elements.map((element) => resolvedLiteralOf(element, bindings));
  const unread = literals.some(
    (literal, at) => literal === undefined && kinds[at] !== 'namespaced',
  );
  if (unread) return [];
  return kinds.includes('namespaced') ? undefined : (literals as readonly Expression[]);
}

function calleeOf(member: TypeElement | ClassElement, name: string): Identifier {
  return member.name !== undefined && isIdentifier(member.name)
    ? member.name
    : createIdentifier(name);
}

export function typeDecoratorsOf(node: Node): readonly Decorator[] {
  if (
    !isParameterDeclaration(node) &&
    !isPropertyDeclaration(node) &&
    !isPropertySignatureDeclaration(node)
  )
    return [];
  const known = cache.get(node);
  if (known !== undefined) return known;
  const out = typeDecoratorsOfType((node as { type?: TypeNode }).type, node);
  cache.set(node, out);
  return out;
}

export function typeDecoratorsOfType(type: TypeNode | undefined, node: Node): readonly Decorator[] {
  const out: Decorator[] = [];
  const decorator = (
    callee: Identifier,
    args: readonly Expression[] | undefined,
    range: TextRange,
  ): void => {
    const expr: Expression =
      args === undefined
        ? callee
        : createCallExpression(callee, undefined, undefined, args, NodeFlags.None);
    const d = createDecorator(expr);
    place(d, range, node);
    if (expr !== callee) place(expr, range, d);
    if (expr !== callee && callee.parent === undefined) place(callee, range, expr);
    made.add(d);
    out.push(d);
  };
  for (const ref of attributeChainOf(type)) {
    const name = ref.typeName as Identifier;
    const args = ref.typeArguments ?? createNodeArray<TypeNode>([]);
    if (name.text === 'inout' || name.text === 'out') {
      // The removed type form is its value type, and `TS8028` is the one diagnostic on it
      // (change 0142).
    } else {
      const literal = literalOf(args[0]);
      decorator(name, literal === undefined ? [] : [literal], ref);
      const options = attributeArgumentsOf(ref).options;
      const read = options === undefined ? undefined : optionsOf(options);
      for (const { name: optionName, member, type: value, bindings } of read?.kind === 'members'
        ? read.members
        : []) {
        if (optionName === 'invariant') {
          if (value !== undefined && optionValueOf(value, bindings) === 'true')
            decorator(calleeOf(member, optionName), undefined, member);
          continue;
        }
        const optionArgs = optionArgumentsOf(optionName, value, bindings);
        if (optionArgs !== undefined) decorator(calleeOf(member, optionName), optionArgs, member);
      }
    }
  }
  return out;
}

export function attributeDecoratorsOf(node: Node): readonly Decorator[] {
  const written = canHaveDecorators(node)
    ? (node.modifiers?.filter(isDecorator) ?? [])
    : ((node as { modifiers?: readonly ModifierLike[] }).modifiers ?? []).filter(isDecorator);
  const typed = typeDecoratorsOf(node);
  return typed.length === 0 ? written : [...written, ...typed];
}
