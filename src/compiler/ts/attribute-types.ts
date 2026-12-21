// Implements: Rule 6.6, Rule 6.7, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { ts } from './api/index.js';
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

export function locationRefusal(argument: ts.Expression | undefined): string {
  const bounded =
    argument !== undefined && ts.isNumericLiteral(argument) && Number.isInteger(+argument.text);
  return bounded && +argument.text > MAX_LOCATION
    ? `@location takes one integer literal from 0 to ${String(MAX_LOCATION)}: @location(0).`
    : '@location takes one non-negative integer literal: @location(0).';
}

export function attributeArgumentsOf(ref: ts.TypeReferenceNode): {
  readonly value?: ts.TypeNode;
  readonly options?: ts.TypeNode;
} {
  const args = ref.typeArguments ?? [];
  const name = (ref.typeName as ts.Identifier).text;
  if (name === 'inout' || name === 'out') return args[0] === undefined ? {} : { value: args[0] };
  const second = args[1];
  if (name === 'builtin' && second !== undefined && isOptionsArgument(second))
    return { options: second };
  return {
    ...(second === undefined ? {} : { value: second }),
    ...(args[2] === undefined ? {} : { options: args[2] }),
  };
}

export function builtinNameOf(ref: ts.TypeReferenceNode): string | undefined {
  const first = ref.typeArguments?.[0];
  if (first === undefined || !ts.isLiteralTypeNode(first)) return undefined;
  const literal = first.literal;
  return ts.isStringLiteral(literal) || ts.isNoSubstitutionTemplateLiteral(literal)
    ? literal.text
    : undefined;
}

export function isBuiltinTypeLiteral(node: ts.Node): node is ts.StringLiteral {
  const literalType = node.parent;
  const ref = literalType?.parent;
  return (
    ts.isStringLiteral(node) &&
    literalType !== undefined &&
    ts.isLiteralTypeNode(literalType) &&
    ref !== undefined &&
    ts.isTypeReferenceNode(ref) &&
    ts.isIdentifier(ref.typeName) &&
    ref.typeName.text === 'builtin' &&
    ref.typeArguments?.[0] === literalType
  );
}

export function isAttributeType(node: ts.TypeNode | undefined): node is ts.TypeReferenceNode {
  return (
    node !== undefined &&
    ts.isTypeReferenceNode(node) &&
    ts.isIdentifier(node.typeName) &&
    Object.hasOwn(ATTRIBUTE_TYPES, node.typeName.text)
  );
}

function standsShadowed(node: ts.TypeReferenceNode, name: string): boolean {
  return namesInScope(node, 'type')
    .slice(0, -1)
    .some((names) => names.includes(name));
}

function attributeTypeBehind(
  node: ts.TypeNode | undefined,
  followed: ReadonlySet<string>,
  via: readonly ts.TypeReferenceNode[],
): ts.TypeReferenceNode | undefined {
  if (isAttributeType(node))
    return via.some((reference) =>
      standsShadowed(reference, (reference.typeName as ts.Identifier).text),
    )
      ? undefined
      : node;
  if (
    node === undefined ||
    !ts.isTypeReferenceNode(node) ||
    !ts.isIdentifier(node.typeName) ||
    node.typeArguments !== undefined
  )
    return undefined;
  const name = node.typeName.text;
  const target = aliasTargetsOf(node.getSourceFile()).get(name);
  if (target === undefined || followed.has(name)) return undefined;
  return attributeTypeBehind(target, new Set([...followed, name]), [...via, node]);
}

export function attributeTypeOf(node: ts.TypeNode | undefined): ts.TypeReferenceNode | undefined {
  return attributeTypeBehind(node, new Set(), []);
}

export function attributeChainOf(type: ts.TypeNode | undefined): readonly ts.TypeReferenceNode[] {
  const chain: ts.TypeReferenceNode[] = [];
  for (
    let ref = attributeTypeOf(type);
    ref !== undefined && !chain.includes(ref);
    ref = attributeTypeOf(attributeArgumentsOf(ref).value)
  )
    chain.push(ref);
  return chain;
}

export function valueTypeOf(node: ts.TypeNode): ts.TypeNode {
  let at: ts.TypeNode = node;
  while (isAttributeType(at)) {
    const value = attributeArgumentsOf(at).value;
    if (value === undefined) return at;
    at = value;
  }
  return at;
}

const made = new WeakSet<ts.Decorator>();
const cache = new WeakMap<ts.Node, readonly ts.Decorator[]>();

export function isTypeDecorator(d: ts.Decorator): boolean {
  return made.has(d);
}

function place<T extends ts.Node>(node: T, range: ts.TextRange, parent: ts.Node): T {
  ts.setTextRange(node, range);
  (node as { parent: ts.Node }).parent = parent;
  return node;
}

function literalOf(node: ts.TypeNode | undefined): ts.Expression | undefined {
  if (node === undefined || !ts.isLiteralTypeNode(node)) return undefined;
  return node.literal as ts.Expression;
}

function resolvedLiteralOf(type: ts.TypeNode, bindings: Bindings): ts.Expression | undefined {
  const read = optionLiteralOf(type, bindings);
  return read.kind === 'literal' ? (read.node.literal as ts.Expression) : undefined;
}

function optionArgumentsOf(
  name: string,
  value: ts.TypeNode | undefined,
  bindings: Bindings,
): readonly ts.Expression[] | undefined {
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
  return kinds.includes('namespaced') ? undefined : (literals as readonly ts.Expression[]);
}

function calleeOf(member: ts.TypeElement | ts.ClassElement, name: string): ts.Identifier {
  return member.name !== undefined && ts.isIdentifier(member.name)
    ? member.name
    : ts.factory.createIdentifier(name);
}

export function typeDecoratorsOf(node: ts.Node): readonly ts.Decorator[] {
  if (!ts.isParameter(node) && !ts.isPropertyDeclaration(node) && !ts.isPropertySignature(node))
    return [];
  const known = cache.get(node);
  if (known !== undefined) return known;
  const out = typeDecoratorsOfType((node as { type?: ts.TypeNode }).type, node);
  cache.set(node, out);
  return out;
}

export function typeDecoratorsOfType(
  type: ts.TypeNode | undefined,
  node: ts.Node,
): readonly ts.Decorator[] {
  const out: ts.Decorator[] = [];
  const f = ts.factory;
  const decorator = (
    callee: ts.Identifier,
    args: readonly ts.Expression[] | undefined,
    range: ts.TextRange,
  ): void => {
    const expr: ts.Expression =
      args === undefined ? callee : f.createCallExpression(callee, undefined, args);
    const d = f.createDecorator(expr);
    place(d, range, node);
    if (expr !== callee) place(expr, range, d);
    if (expr !== callee && callee.parent === undefined) place(callee, range, expr);
    made.add(d);
    out.push(d);
  };
  for (const ref of attributeChainOf(type)) {
    const name = ref.typeName as ts.Identifier;
    const args = ref.typeArguments ?? ts.factory.createNodeArray<ts.TypeNode>();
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

export function attributeDecoratorsOf(node: ts.Node): readonly ts.Decorator[] {
  const written = ts.canHaveDecorators(node)
    ? (ts.getDecorators(node) ?? [])
    : ((node as { modifiers?: readonly ts.ModifierLike[] }).modifiers ?? []).filter(ts.isDecorator);
  const typed = typeDecoratorsOf(node);
  return typed.length === 0 ? written : [...written, ...typed];
}
