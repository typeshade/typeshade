// Implements: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { LANE_FAMILIES } from '../../../core/ir/lanes.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  EntityName,
  InterfaceDeclaration,
  Node,
  PropertyDeclaration,
  TypeNode,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isArrayTypeNode,
  isClassDeclaration,
  isConstructorDeclaration,
  isExpressionWithTypeArguments,
  isGetAccessorDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isParenthesizedTypeNode,
  isPrivateIdentifier,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isQualifiedName,
  isSetAccessorDeclaration,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeOperatorNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { type ShaderType, typeKey } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { withTypeArguments } from '../generics.js';
import { initializerType } from '../initializer-type.js';
import { MATH_CONST_ALIAS, MATH_MEMBER_NAMES } from '../math-alias.js';
import { inferredFieldType } from '../structs/field-shapes.js';
import { isLibraryTypeName, lookupTypeName, mapTsTypeToShaderType } from '../type-map.js';
import type { TypeNames } from './builtin-declarations.js';
import { hasNoWrittenType } from '../written-annotation.js';

export const VECTOR_NAME = /^vec([234])(f64|i|u|b)?$/;

const UNDECLARED: ReadonlySet<string> = new Set(['inout', 'out', 'ptr']);

export const isDeclaredByLibrary = (name: string): boolean =>
  isLibraryTypeName(name) && !UNDECLARED.has(name);

export const EMPTY_LIBRARY_INTERFACES: ReadonlySet<string> = new Set([
  'Boolean',
  'CallableFunction',
  'Function',
  'IArguments',
  'NewableFunction',
  'Number',
  'Object',
  'RegExp',
  'String',
]);

const CONSOLE_METHODS: Readonly<Record<string, SyntaxKind>> = {
  log: SyntaxKind.AnyKeyword,
  info: SyntaxKind.AnyKeyword,
  debug: SyntaxKind.AnyKeyword,
  warn: SyntaxKind.AnyKeyword,
  error: SyntaxKind.AnyKeyword,
  table: SyntaxKind.UnknownKeyword,
};

export interface Verdict {
  readonly reason?: string;
  readonly unread?: boolean;
}

const TAKEN: Verdict = {};
const UNREAD: Verdict = { unread: true };
const refused = (reason: string): Verdict => ({ reason });

const NO_OBJECT_TYPE = 'The "extends" clause names no object type of this file.';
const CYCLE = 'The "extends" clause makes a cycle.';

interface Expected {
  readonly type: string;
  readonly readonly: 'required' | 'refused' | 'either';
}

function vectorMember(vector: string, member: string): Expected | undefined {
  const [, size, suffix = ''] = VECTOR_NAME.exec(vector)!;
  const families = LANE_FAMILIES.map((letters) => letters.slice(0, Number(size)));
  const of = (letters: string): boolean => [...member].every((c) => letters.includes(c));
  if (member.length < 1 || member.length > 4 || !families.some(of)) return undefined;
  const element = { '': 'f32', i: 'i32', u: 'u32', b: 'bool', f64: 'f64' }[suffix]!;
  if (member.length === 1) return { type: element, readonly: 'refused' };
  return { type: `vec${String(member.length)}${suffix}`, readonly: 'either' };
}

function libraryMember(owner: string, member: string): Expected | undefined {
  if (VECTOR_NAME.test(owner)) return vectorMember(owner, member);
  if (owner === 'MathObject' && Object.hasOwn(MATH_CONST_ALIAS, member))
    return { type: 'f32', readonly: 'required' };
  if (owner === 'SymbolConstructor' && member === 'iterator')
    return { type: 'unique symbol', readonly: 'required' };
  return undefined;
}

function isLibraryMethod(owner: string, name: string): boolean {
  if (owner === 'Console') return Object.hasOwn(CONSOLE_METHODS, name);
  return (
    owner === 'MathObject' &&
    MATH_MEMBER_NAMES.includes(name) &&
    !Object.hasOwn(MATH_CONST_ALIAS, name)
  );
}

const unwrapped = (type: TypeNode): TypeNode =>
  isParenthesizedTypeNode(type) ? unwrapped(type.type) : type;

type Bound = ReadonlyMap<string, ShaderType> | undefined;

interface Walk {
  readonly owner: string;
  readonly root: Node;
  readonly names: TypeNames;
  readonly onPath: Set<Node>;
  readonly done: Set<Node>;
}

function mapped(type: TypeNode | undefined, bound: Bound) {
  const scratch: TsCompilerDiagnostic[] = [];
  const found = withTypeArguments(bound, () =>
    mapTsTypeToShaderType(type, type!.getSourceFile(), scratch),
  );
  return { found, reported: scratch.length > 0 };
}

function typeVerdict(
  written: TypeNode | undefined,
  expected: string,
  names: TypeNames,
  bound: Bound,
): 'same' | 'differs' | 'unread' {
  if (written === undefined) return 'unread';
  let type = unwrapped(written);
  const seen = new Set<Node>();
  while (isTypeReferenceNode(type) && isIdentifier(type.typeName)) {
    const { text } = type.typeName;
    if (isDeclaredByLibrary(text) || bound?.has(text) === true) break;
    const next = names.declarationOf(type.typeName);
    if (next === undefined || !isTypeAliasDeclaration(next) || next.typeParameters) break;
    if (seen.has(next)) return 'unread';
    seen.add(next);
    type = unwrapped(next.type);
  }
  if (expected === 'unique symbol') {
    const unique = isTypeOperatorNode(type) && type.operator === SyntaxKind.UniqueKeyword;
    return unique ? 'same' : 'differs';
  }
  if (type.kind === SyntaxKind.NumberKeyword) return 'differs';
  const { found } = mapped(type, bound);
  if (found === undefined) return 'unread';
  return typeKey(found) === typeKey(lookupTypeName(expected)!) ? 'same' : 'differs';
}

function initializerVerdict(
  member: PropertyDeclaration,
  name: string,
  expected: string,
): 'same' | 'differs' | 'unread' {
  if (member.initializer === undefined) return 'unread';
  const sourceFile = member.getSourceFile();
  const holder = (member.parent as ClassDeclaration).name?.text ?? '';
  const found =
    inferredFieldType(member, holder, name, sourceFile, []) ??
    initializerType(member.initializer, sourceFile);
  if (found === undefined) return 'unread';
  return typeKey(found) === typeKey(lookupTypeName(expected)!) ? 'same' : 'differs';
}

function isAnyArray(type: TypeNode, element: SyntaxKind): boolean {
  if (isArrayTypeNode(type)) return type.elementType.kind === element;
  if (isTypeOperatorNode(type) && type.operator === SyntaxKind.ReadonlyKeyword)
    return isAnyArray(type.type, element);
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return false;
  const [first, ...more] = type.typeArguments ?? [];
  const array = type.typeName.text === 'Array' || type.typeName.text === 'ReadonlyArray';
  return array && first?.kind === element && more.length === 0;
}

function isConsoleSignature(name: string, member: Node): boolean {
  if (!isMethodSignatureDeclaration(member)) return false;
  const element = CONSOLE_METHODS[name]!;
  const [parameter, ...more] = member.parameters;
  if (parameter?.type === undefined || more.length > 0) return false;
  const rest = parameter.dotDotDotToken !== undefined;
  return (
    member.typeParameters === undefined &&
    rest === (name !== 'table') &&
    (rest ? isAnyArray(parameter.type, element) : parameter.type.kind === element) &&
    member.type?.kind === SyntaxKind.VoidKeyword
  );
}

function methodVerdict(owner: string, name: string, member: Node): Verdict {
  if (isLibraryMethod(owner, name)) {
    if (owner !== 'Console')
      return refused(`A file does not declare the method "${name}" of "${owner}" again.`);
    if (isConsoleSignature(name, member)) return TAKEN;
    return refused(`The method "${name}" of "${owner}" is declared with another signature.`);
  }
  if (libraryMember(owner, name) === undefined)
    return refused(`"${owner}" has no method "${name}".`);
  return refused(`The member "${name}" of "${owner}" is not a method.`);
}

const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  (node as { modifiers?: readonly Node[] }).modifiers?.some((m) => m.kind === kind) === true;

function writtenType(member: Node): TypeNode | undefined {
  if (isSetAccessorDeclaration(member)) return member.parameters[0]?.type;
  return (member as { type?: TypeNode }).type;
}

function memberVerdict(walk: Walk, member: Node, bound: Bound): Verdict {
  const { owner, names } = walk;
  const written = (member as { name?: Node }).name;
  const hidden =
    hasModifier(member, SyntaxKind.PrivateKeyword) ||
    hasModifier(member, SyntaxKind.ProtectedKeyword) ||
    (written !== undefined && isPrivateIdentifier(written));
  if (hidden) return refused(`A file adds no private or protected member to "${owner}".`);
  if (written === undefined || !(isIdentifier(written) || isStringLiteral(written)))
    return refused(`A file adds no call, construct, index or computed member to "${owner}".`);
  const name = written.text;
  if (isMethodSignatureDeclaration(member) || isMethodDeclaration(member))
    return methodVerdict(owner, name, member);
  const known = libraryMember(owner, name);
  const said = `The member "${name}" of "${owner}"`;
  if (known === undefined) {
    if (isLibraryMethod(owner, name)) return refused(`${said} is a method.`);
    return refused(`"${owner}" has no member "${name}".`);
  }
  const accessor = isGetAccessorDeclaration(member) || isSetAccessorDeclaration(member);
  const own = member.parent === walk.root;
  const mark = (member as { postfixToken?: Node }).postfixToken?.kind;
  if (own && mark === SyntaxKind.QuestionToken) return refused(`${said} is not optional.`);
  if (own && !accessor) {
    const readonly = hasModifier(member, SyntaxKind.ReadonlyKeyword);
    if (readonly && known.readonly === 'refused') return refused(`${said} is not "readonly".`);
    if (!readonly && known.readonly === 'required') return refused(`${said} is "readonly".`);
  }
  const verdict =
    isPropertyDeclaration(member) && hasNoWrittenType(member, member.getSourceFile())
      ? initializerVerdict(member, name, known.type)
      : isPropertySignatureDeclaration(member) && member.type === undefined
        ? 'differs'
        : typeVerdict(writtenType(member), known.type, names, bound);
  if (verdict === 'unread') return UNREAD;
  return verdict === 'same' ? TAKEN : refused(`${said} has the type "${known.type}".`);
}

function together<T>(items: readonly T[], judge: (item: T) => Verdict): Verdict {
  let unread = false;
  for (const item of items) {
    const verdict = judge(item);
    if (verdict.reason !== undefined) return verdict;
    unread ||= verdict.unread === true;
  }
  return unread ? UNREAD : TAKEN;
}

function classMembers(declaration: ClassDeclaration): Node[] {
  return declaration.members.flatMap((member): Node[] => {
    if (isConstructorDeclaration(member))
      return member.parameters.filter((p) => (p.modifiers?.length ?? 0) > 0);
    const instance =
      isPropertyDeclaration(member) ||
      isMethodDeclaration(member) ||
      isGetAccessorDeclaration(member) ||
      isSetAccessorDeclaration(member);
    return instance && !hasModifier(member, SyntaxKind.StaticKeyword) ? [member] : [];
  });
}

function heritageVerdict(
  walk: Walk,
  declaration: InterfaceDeclaration | ClassDeclaration,
  bound: Bound,
): Verdict {
  const clauses = (declaration.heritageClauses ?? []).filter(
    (c) => c.token === SyntaxKind.ExtendsKeyword,
  );
  return together(
    clauses.flatMap((c) => [...c.types]),
    (heritage) => {
      const named = isExpressionWithTypeArguments(heritage)
        ? heritage.expression
        : (heritage as { typeName: Node }).typeName;
      return baseVerdict(walk, named, heritage.typeArguments ?? [], bound);
    },
  );
}

function typeArgumentsBound(
  parameters: readonly TypeParameterDeclaration[],
  given: readonly TypeNode[],
  outer: Bound,
): Bound {
  const out = new Map<string, ShaderType>();
  for (const [i, parameter] of parameters.entries()) {
    const argument = given[i] ?? parameter.defaultType;
    const found = argument === undefined ? undefined : mapped(argument, outer).found;
    if (found === undefined) return undefined;
    out.set(parameter.name.text, found);
  }
  return out;
}

function baseVerdict(walk: Walk, named: Node, given: readonly TypeNode[], bound: Bound): Verdict {
  if (!isIdentifier(named) && !isQualifiedName(named)) return refused(NO_OBJECT_TYPE);
  const found = walk.names.declarationOf(named as EntityName);
  if (found === undefined) {
    const empty = isIdentifier(named) && EMPTY_LIBRARY_INTERFACES.has(named.text);
    return empty ? TAKEN : refused(NO_OBJECT_TYPE);
  }
  const object =
    isInterfaceDeclaration(found) || isClassDeclaration(found) || isTypeAliasDeclaration(found);
  if (!object) return refused(NO_OBJECT_TYPE);
  const parameters = found.typeParameters ?? [];
  if (parameters.length > 0 && !isClassDeclaration(found)) return UNREAD;
  if (parameters.length === 0 && given.length > 0) return refused(NO_OBJECT_TYPE);
  if (walk.onPath.has(found)) return isTypeAliasDeclaration(found) ? UNREAD : refused(CYCLE);
  if (walk.done.has(found)) return TAKEN;
  const inner = parameters.length > 0 ? typeArgumentsBound(parameters, given, bound) : undefined;
  if (parameters.length > 0 && inner === undefined) return UNREAD;
  walk.onPath.add(found);
  const verdict = isTypeAliasDeclaration(found)
    ? objectTypeVerdict(walk, found.type, inner)
    : declarationVerdict(walk, found, inner);
  walk.onPath.delete(found);
  if (verdict === TAKEN && parameters.length === 0) walk.done.add(found);
  return verdict;
}

function objectTypeVerdict(walk: Walk, written: TypeNode, bound: Bound): Verdict {
  const type = unwrapped(written);
  if (isTypeLiteralNode(type))
    return together([...type.members], (member) => memberVerdict(walk, member, bound));
  if (isIntersectionTypeNode(type))
    return together([...type.types], (part) => objectTypeVerdict(walk, part, bound));
  if (isTypeReferenceNode(type))
    return baseVerdict(walk, type.typeName, type.typeArguments ?? [], bound);
  return refused(NO_OBJECT_TYPE);
}

function declarationVerdict(
  walk: Walk,
  declaration: InterfaceDeclaration | ClassDeclaration,
  bound: Bound,
): Verdict {
  const members: readonly Node[] = isClassDeclaration(declaration)
    ? classMembers(declaration)
    : declaration.members;
  const own = together(members, (member) => memberVerdict(walk, member, bound));
  if (own.reason !== undefined) return own;
  const above = heritageVerdict(walk, declaration, bound);
  return above === TAKEN ? own : above;
}

export function additionVerdict(
  owner: string,
  declaration: InterfaceDeclaration,
  names: TypeNames,
): Verdict {
  const walk: Walk = {
    owner,
    root: declaration,
    names,
    onPath: new Set([declaration]),
    done: new Set(),
  };
  return declarationVerdict(walk, declaration, undefined);
}
